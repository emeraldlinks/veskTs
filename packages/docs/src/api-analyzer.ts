import ts from 'typescript';
import type { ApiRouteNode, IntelligenceCertainty, IntelligenceSourceLocation } from '@vesk/types';
import type {
  CookieRuleRecord,
  IntelligenceDiagnostic,
  OperationRecord,
  ParameterRecord,
  RequestBodyEncoding,
  RequestBodyRecord,
  ResponseHeaderRecord,
  ResponseRecord,
  RouteRecord,
  SchemaNode,
  SecurityRequirementRecord,
} from '@vesk/docs/src/ir';
import { SchemaRegistry, provenanceSchema, sourceLocationFromNode } from '@vesk/docs/src/schema';
import { dedupeSecurityRequirements, detectSecurity } from '@vesk/docs/src/auth';

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
type HttpMethod = (typeof HTTP_METHODS)[number];
const TAG_SEPARATOR = ' / ';
const REQUEST_BODY_METHODS = new Set(['json', 'formData', 'formDataAs', 'text', 'parseForm', 'toRecord', 'file', 'files']);
const FORM_BODY_METHODS = new Set(['formData', 'formDataAs', 'parseForm', 'toRecord', 'file', 'files']);
const MULTIPART_BODY_METHODS = new Set(['parseForm', 'toRecord', 'file', 'files']);
const TYPED_PARAM_METHODS = new Map<string, ParameterRecord['location']>([
  ['queryAs', 'query'],
  ['headersAs', 'header'],
  ['cookiesAs', 'cookie'],
  ['paramsAs', 'path'],
]);

interface HandlerInfo {
  method: HttpMethod;
  name: string;
  node: ts.FunctionLikeDeclaration | ts.VariableDeclaration | ts.ExportSpecifier;
  parameterNames: string[];
}

interface OperationContext {
  checker: ts.TypeChecker;
  registry: SchemaRegistry;
  route: ApiRouteNode;
  sourceFile: ts.SourceFile;
  projectRoot: string;
  diagnostics: IntelligenceDiagnostic[];
  handler: HandlerInfo;
  routeTags: string[];
  inheritedSecurity: SecurityRequirementRecord[];
  defaultSecurityScheme: string;
}

interface SchemaResult {
  schema: SchemaNode;
  ref: string | null;
}

function isHttpMethod(value: string): value is HttpMethod {
  return HTTP_METHODS.some((method) => method === value);
}

function identifierText(node: ts.Node | undefined): string {
  if (!node) return '';
  if (ts.isIdentifier(node) || ts.isStringLiteral(node) || ts.isNumericLiteral(node)) return node.text;
  return node.getText();
}

function expressionText(node: ts.Expression): string {
  if (ts.isIdentifier(node) || ts.isStringLiteral(node)) return node.text;
  if (ts.isPropertyAccessExpression(node)) return `${expressionText(node.expression)}.${node.name.text}`;
  if (ts.isCallExpression(node)) return expressionText(node.expression);
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node) || ts.isAwaitExpression(node)) return expressionText(node.expression);
  return '';
}

function unwrap(node: ts.Expression): ts.Expression {
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node) || ts.isAwaitExpression(node) || ts.isSatisfiesExpression(node)) {
    return unwrap(node.expression);
  }
  return node;
}

function isResponseReceiver(node: ts.Expression): boolean {
  const text = expressionText(node);
  return text === 'VeskResponse' || text === 'Response' || text.endsWith('Response') || text === 'res' || text === 'response';
}

function callCallee(call: ts.CallExpression): ts.Expression {
  return unwrap(call.expression);
}

function callMethodName(call: ts.CallExpression): string {
  const callee = callCallee(call);
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  if (ts.isIdentifier(callee)) return callee.text;
  return '';
}

function callReceiver(call: ts.CallExpression): ts.Expression | null {
  const callee = callCallee(call);
  return ts.isPropertyAccessExpression(callee) ? callee.expression : null;
}

function isRequestBodyCall(call: ts.CallExpression): boolean {
  const method = callMethodName(call);
  if (!REQUEST_BODY_METHODS.has(method)) return false;
  if (method === 'parseForm' || method === 'toRecord') return callReceiver(call) === null;
  const receiver = callReceiver(call);
  return receiver !== null && !isResponseReceiver(receiver);
}

function isTypedParamCall(call: ts.CallExpression): boolean {
  if (!TYPED_PARAM_METHODS.has(callMethodName(call))) return false;
  const receiver = callReceiver(call);
  return receiver !== null && !isResponseReceiver(receiver);
}

function callTypeInfo(call: ts.CallExpression): { typeNode?: ts.TypeNode; certainty?: IntelligenceCertainty } {
  if (call.typeArguments && call.typeArguments.length > 0) {
    return { typeNode: call.typeArguments[0], certainty: 'explicit' };
  }
  let current: ts.Node = call;
  while (
    current.parent &&
    (ts.isAwaitExpression(current.parent) || ts.isParenthesizedExpression(current.parent) || ts.isAsExpression(current.parent))
  ) {
    current = current.parent;
  }
  if (ts.isAsExpression(current) && current.type) {
    return { typeNode: current.type, certainty: 'explicit' };
  }
  if (ts.isVariableDeclaration(current.parent) && current.parent.type) {
    return { typeNode: current.parent.type, certainty: 'resolved' };
  }
  return {};
}

function isUploadCall(call: ts.CallExpression): boolean {
  const method = callMethodName(call);
  return method === 'file' || method === 'files';
}

function uploadOptionsObject(call: ts.CallExpression): ts.ObjectLiteralExpression | null {
  for (const raw of [call.arguments[1], call.arguments[0]]) {
    if (!raw) continue;
    const node = unwrap(raw);
    if (ts.isObjectLiteralExpression(node)) return node;
  }
  return null;
}

function uploadMaxItems(call: ts.CallExpression): number | undefined {
  const options = uploadOptionsObject(call);
  if (!options) return undefined;
  for (const property of options.properties) {
    if (!ts.isPropertyAssignment(property)) continue;
    if (identifierText(property.name) !== 'maxFiles') continue;
    const initializer = unwrap(property.initializer);
    if (ts.isNumericLiteral(initializer)) return Number(initializer.text);
  }
  return undefined;
}

function uploadRequired(call: ts.CallExpression): boolean {
  if (callMethodName(call) === 'file') return true;
  const options = uploadOptionsObject(call);
  if (!options) return true;
  for (const property of options.properties) {
    if (!ts.isPropertyAssignment(property)) continue;
    if (identifierText(property.name) !== 'required') continue;
    if (unwrap(property.initializer).kind === ts.SyntaxKind.FalseKeyword) return false;
  }
  return true;
}

function uploadFieldSchema(call: ts.CallExpression): SchemaNode | null {
  if (!isUploadCall(call)) return null;
  const binary: SchemaNode = { type: 'string', format: 'binary' };
  const property: SchemaNode = callMethodName(call) === 'files' ? { type: 'array', items: binary } : binary;
  if (callMethodName(call) === 'files') {
    const maxItems = uploadMaxItems(call);
    if (maxItems !== undefined) property.maxItems = maxItems;
  }
  const field = call.arguments[0];
  if (field && ts.isStringLiteral(field) && field.text) {
    return {
      type: 'object',
      properties: { [field.text]: property },
      required: uploadRequired(call) ? [field.text] : [],
    };
  }
  return { type: 'object', additionalProperties: property };
}

function schemaObject(schema: SchemaNode | null | undefined): Record<string, unknown> | null {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return null;
  return schema as Record<string, unknown>;
}

const SCHEMA_REF_PREFIX = '#/components/schemas/';

function resolveSchemaPath(
  schema: SchemaNode | null | undefined,
  context: OperationContext,
  seen: Set<string>
): { schema: SchemaNode; seen: Set<string> } {
  const object = schemaObject(schema);
  if (!object) return { schema: {}, seen };
  const ref = object.$ref;
  if (typeof ref === 'string' && ref.startsWith(SCHEMA_REF_PREFIX)) {
    const id = ref.slice(SCHEMA_REF_PREFIX.length);
    if (seen.has(id)) return { schema: {}, seen };
    const record = context.registry.records.get(id);
    if (!record) return { schema: schema as SchemaNode, seen };
    const next = new Set(seen);
    next.add(id);
    return resolveSchemaPath(record.schema, context, next);
  }
  return { schema: schema as SchemaNode, seen };
}

function resolvedSchema(schema: SchemaNode | null | undefined, context: OperationContext): SchemaNode {
  return resolveSchemaPath(schema, context, new Set()).schema;
}

function objectProperties(
  schema: SchemaNode | null | undefined,
  context: OperationContext,
  seen = new Set<string>()
): Record<string, SchemaNode> | null {
  const resolvedPath = resolveSchemaPath(schema, context, seen);
  const resolved = schemaObject(resolvedPath.schema);
  if (!resolved) return null;
  const properties: Record<string, SchemaNode> = {};
  const direct = schemaObject(resolved.properties as SchemaNode | undefined);
  if (direct) {
    for (const [name, value] of Object.entries(direct)) properties[name] = (value ?? {}) as SchemaNode;
  }
  if (Array.isArray(resolved.allOf)) {
    for (const part of resolved.allOf) {
      const nested = objectProperties(part as SchemaNode, context, new Set(resolvedPath.seen));
      if (nested) Object.assign(properties, nested);
    }
  }
  return Object.keys(properties).length > 0 ? properties : null;
}

function isBinarySchema(
  schema: SchemaNode | null | undefined,
  context: OperationContext,
  seen = new Set<string>()
): boolean {
  const resolvedPath = resolveSchemaPath(schema, context, seen);
  const resolved = schemaObject(resolvedPath.schema);
  if (!resolved) return false;
  if (resolved.format === 'binary') return true;
  for (const key of ['anyOf', 'allOf']) {
    const parts = resolved[key];
    if (Array.isArray(parts) && parts.some((part) => isBinarySchema(part as SchemaNode, context, new Set(resolvedPath.seen)))) return true;
  }
  if (resolved.type === 'array') return isBinarySchema((resolved.items ?? {}) as SchemaNode, context, new Set(resolvedPath.seen));
  const properties = schemaObject(resolved.properties as SchemaNode | undefined);
  if (properties) {
    return Object.values(properties).some((value) => isBinarySchema(value as SchemaNode, context, new Set(resolvedPath.seen)));
  }
  return false;
}

function isFlatFormSchema(
  schema: SchemaNode | null | undefined,
  context: OperationContext,
  seen = new Set<string>()
): boolean {
  const resolvedPath = resolveSchemaPath(schema, context, seen);
  const resolved = schemaObject(resolvedPath.schema);
  if (!resolved) return false;
  if (resolved.format === 'binary') return true;
  if (Array.isArray(resolved.enum)) return true;
  const type = resolved.type;
  if (type === 'string' || type === 'number' || type === 'integer' || type === 'boolean' || type === 'null') return true;
  if (Array.isArray(resolved.anyOf)) {
    return resolved.anyOf.every((part) => {
      const object = schemaObject(part);
      if (object?.type === 'null') return true;
      return isFlatFormSchema(part as SchemaNode, context, new Set(resolvedPath.seen));
    });
  }
  if (Array.isArray(resolved.allOf)) {
    return resolved.allOf.every((part) => isFlatFormSchema(part as SchemaNode, context, new Set(resolvedPath.seen)));
  }
  if (type === 'array') return isFlatFormSchema((resolved.items ?? {}) as SchemaNode, context, new Set(resolvedPath.seen));
  return false;
}

function parameterSchema(schema: SchemaNode): SchemaNode {
  const object = schemaObject(schema);
  const parts = object?.anyOf;
  if (Array.isArray(parts)) {
    const nonNull = parts.filter((part) => schemaObject(part as SchemaNode)?.type !== 'null');
    if (nonNull.length === 1) return parameterSchema(nonNull[0] as SchemaNode);
  }
  return schema;
}

function validateFormSchema(schema: SchemaNode | null, context: OperationContext, source: IntelligenceSourceLocation): void {
  const properties = objectProperties(schema, context);
  if (!properties) {
    context.diagnostics.push({
      code: 'VESK-DOCS-004',
      message: 'Form body schema must be an object with flat fields.',
      severity: 'warning',
      source,
    });
    return;
  }
  for (const [name, property] of Object.entries(properties)) {
    if (isFlatFormSchema(property, context)) continue;
    context.diagnostics.push({
      code: 'VESK-DOCS-004',
      message: `Form field "${name}" must be a flat primitive, enum, array, or binary file.`,
      severity: 'warning',
      source,
    });
  }
}

function formEncoding(schema: SchemaNode | null, context: OperationContext): Record<string, RequestBodyEncoding> | undefined {
  const properties = objectProperties(schema, context);
  if (!properties) return undefined;
  const encoding: Record<string, RequestBodyEncoding> = {};
  for (const [name, property] of Object.entries(properties)) {
    if (isBinarySchema(property, context, new Set())) {
      encoding[name] = { contentType: 'application/octet-stream' };
      continue;
    }
    const resolved = schemaObject(resolvedSchema(property, context));
    const arrayPart = (part: unknown): boolean => schemaObject(part as SchemaNode)?.type === 'array';
    if (resolved?.type === 'array' || (Array.isArray(resolved?.anyOf) && resolved.anyOf.some(arrayPart))) {
      encoding[name] = { style: 'form', explode: true };
    }
  }
  return Object.keys(encoding).length > 0 ? encoding : undefined;
}

function inlineFormSchema(schema: SchemaNode | null, context: OperationContext): SchemaNode | null {
  const resolved = resolvedSchema(schema, context);
  return schemaObject(resolved) ? { ...resolved } : schema;
}

function jsdocComment(comment: string | ts.NodeArray<ts.JSDocComment> | undefined): string {
  if (comment === undefined) return '';
  if (typeof comment === 'string') return comment.trim();
  const parts: string[] = [];
  for (const part of comment) {
    if (typeof part === 'string') parts.push(part);
    else if ('text' in part && typeof part.text === 'string') parts.push(part.text);
  }
  return parts.join('').trim();
}

function jsdocInfo(node: ts.Node): { summary: string | null; description: string | null; tags: ts.JSDocTag[] } {
  const tags = [...ts.getJSDocTags(node)];
  let summary: string | null = null;
  let description: string | null = null;
  for (const tag of tags) {
    const text = jsdocComment(tag.comment);
    if (tag.tagName.text === 'summary' && text) summary = text;
    if (tag.tagName.text === 'description' && text) description = text;
  }
  const docs = ts.getJSDocCommentsAndTags(node);
  for (const doc of docs) {
    if (!ts.isJSDoc(doc)) continue;
    const text = jsdocComment(doc.comment);
    if (text) {
      if (!description) description = text;
      else if (!summary) summary = text;
    }
  }
  return { summary, description, tags };
}

function splitTagPath(text: string): string[] {
  return text
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function humanizeTagSegment(segment: string): string {
  let out = '';
  let upper = true;
  for (const ch of segment) {
    if (ch === '-' || ch === '_' || ch === '.') {
      if (out.length > 0 && out[out.length - 1] !== ' ') out += ' ';
      upper = true;
      continue;
    }
    out += upper ? ch.toUpperCase() : ch;
    upper = false;
  }
  return out || segment;
}

function routeDirectoryTags(path: string): string[] {
  const segments: string[] = [];
  for (const segment of path.split('/')) {
    if (!segment || segment[0] === ':') continue;
    if (segment[0] === '(' && segment[segment.length - 1] === ')') continue;
    segments.push(humanizeTagSegment(segment));
  }
  return segments.length > 0 ? segments : ['API'];
}

function operationTags(tags: ts.JSDocTag[], routeTags: string[]): string[] {
  const primary: string[] = [];
  const subgroup: string[] = [];
  for (const tag of tags) {
    const parts = splitTagPath(jsdocComment(tag.comment));
    if (parts.length === 0) continue;
    if (tag.tagName.text === 'tag' || tag.tagName.text === 'group') primary.push(...parts);
    else if (tag.tagName.text === 'subgroup') subgroup.push(...parts);
  }
  const path = primary.length > 0 ? [...primary, ...subgroup] : [...routeTags, ...subgroup];
  return [path.join(TAG_SEPARATOR)];
}

function forEachDescendant(node: ts.Node, visit: (child: ts.Node) => void): void {
  ts.forEachChild(node, (child) => {
    visit(child);
    forEachDescendant(child, visit);
  });
}

function exportedHandlers(sourceFile: ts.SourceFile): HandlerInfo[] {
  const handlers: HandlerInfo[] = [];
  for (const statement of sourceFile.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && hasExportModifier(statement)) {
      const method = statement.name.text;
      if (isHttpMethod(method)) {
        handlers.push({
          method,
          name: statement.name.text,
          node: statement,
          parameterNames: statement.parameters.map((parameter) => identifierText(parameter.name)),
        });
      }
    }
    if (ts.isVariableStatement(statement) && hasExportModifier(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        const method = identifierText(declaration.name);
        if (!isHttpMethod(method)) continue;
        handlers.push({ method, name: method, node: declaration, parameterNames: [] });
      }
    }
    if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const specifier of statement.exportClause.elements) {
        const method = specifier.name.text;
        if (!isHttpMethod(method)) continue;
        handlers.push({ method, name: method, node: specifier, parameterNames: [] });
      }
    }
  }
  return handlers;
}

function hasExportModifier(node: ts.Node): boolean {
  const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return Boolean(modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword));
}

function sanitizeId(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    const code = ch.charCodeAt(0);
    if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122) || (code >= 48 && code <= 57) || ch === '_' || ch === '-') out += ch;
    else out += '_';
  }
  return out || 'operation';
}

function openApiPath(path: string): string {
  const segments: string[] = [];
  let current = '';
  for (let i = 0; i < path.length; i++) {
    const ch = path[i];
    if (ch === '/') {
      if (current.length > 0) segments.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.length > 0) segments.push(current);
  return `/${segments
    .map((segment) => (segment.length > 0 && segment[0] === ':' ? `{${segment.slice(1)}}` : segment))
    .join('/')}`;
}

function pathParameterNames(path: string): string[] {
  const names: string[] = [];
  const segments = path.split('/');
  for (const segment of segments) {
    if (segment.length > 1 && segment[0] === ':') names.push(segment.slice(1));
  }
  return names;
}

function sourceFor(node: ts.Node | undefined, context: OperationContext): IntelligenceSourceLocation {
  return sourceLocationFromNode(node) ?? {
    file: context.sourceFile.fileName,
    line: 1,
    column: 1,
  };
}

function resolveSchema(type: ts.Type, hint: string, node: ts.Node | undefined, context: OperationContext, certainty: IntelligenceCertainty, nameHint?: string): SchemaResult {
  const source = sourceFor(node, context);
  const resolution = context.registry.schemaFor(type, { nameHint: nameHint ?? hint, node, source, certainty });
  return { schema: resolution.schema, ref: resolution.ref };
}

function inferParameterRequired(type: ts.Type): boolean {
  if (!type.isUnion()) return true;
  return !type.types.some((part) => Boolean(part.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null)));
}

function pathParameters(context: OperationContext, typed: ParameterRecord[] = []): ParameterRecord[] {
  const names = pathParameterNames(context.route.fullPath);
  const typedByName = new Map(typed.filter((param) => param.location === 'path').map((param) => [param.name, param]));
  const params: ParameterRecord[] = [];
  for (const name of names) {
    const typedParam = typedByName.get(name);
    if (typedParam) {
      params.push({ ...typedParam, required: true });
      continue;
    }
    let numeric = false;
    forEachDescendant(context.handler.node, (node) => {
      if (!ts.isCallExpression(node)) return;
      const callee = expressionText(node.expression);
      if (callee !== 'Number' && callee !== 'parseInt' && callee !== 'parseFloat') return;
      const arg = node.arguments[0];
      if (arg && expressionText(unwrap(arg)) === `params.${name}`) numeric = true;
      if (arg && expressionText(unwrap(arg)).endsWith(`.params.${name}`)) numeric = true;
    });
    const source = sourceFor(context.handler.node, context);
    params.push({
      name,
      location: 'path',
      required: true,
      description: context.route.isCatchAll && name === names[names.length - 1] ? 'Remaining path segments' : null,
      schema: { type: numeric ? 'number' : 'string' },
      provenance: provenanceSchema({ type: numeric ? 'number' : 'string' }, numeric ? 'inferred' : 'explicit', source),
    });
  }
  return params;
}

function requestBodies(context: OperationContext): RequestBodyRecord[] {
  const bodies: RequestBodyRecord[] = [];
  forEachDescendant(context.handler.node, (node) => {
    if (!ts.isCallExpression(node)) return;
    if (!isRequestBodyCall(node)) return;
    const methodName = callMethodName(node);
    const source = sourceFor(node, context);
    const { typeNode, certainty: inferredCertainty = 'unknown' } = callTypeInfo(node);
    const directUploadSchema = uploadFieldSchema(node);
    let certainty = directUploadSchema ? 'explicit' : inferredCertainty;
    let schema: SchemaNode = directUploadSchema ?? {};
    let ref: string | null = null;
    if (directUploadSchema) {
      certainty = 'explicit';
    } else if (typeNode) {
      const type = context.checker.getTypeFromTypeNode(typeNode);
      const result = resolveSchema(type, 'RequestBody', typeNode, context, certainty, identifierText(typeNode) || 'RequestBody');
      schema = result.schema;
      ref = result.ref;
    } else {
      context.diagnostics.push({
        code: 'VESK-DOCS-001',
        message: 'Request body type could not be resolved; add a type argument to a typed body read.',
        severity: 'warning',
        source,
      });
    }
    let contentType = methodName === 'json' ? 'application/json' : 'text/plain';
    let inline = false;
    let encoding: Record<string, RequestBodyEncoding> | undefined;
    if (FORM_BODY_METHODS.has(methodName)) {
      if (!isUploadCall(node)) validateFormSchema(schema, context, source);
      schema = inlineFormSchema(schema, context) ?? {};
      contentType = MULTIPART_BODY_METHODS.has(methodName) || isBinarySchema(schema, context)
        ? 'multipart/form-data'
        : 'application/x-www-form-urlencoded';
      encoding = contentType === 'multipart/form-data' ? formEncoding(schema, context) : undefined;
      inline = true;
    }
    bodies.push({
      contentType,
      required: true,
      schema,
      schemaRef: ref,
      ...(inline ? { inline } : {}),
      ...(encoding ? { encoding } : {}),
      provenance: provenanceSchema(schema, certainty, source, certainty === 'unknown' ? 'No typed body source found' : undefined),
    });
  });
  return bodies;
}

function typedParameters(context: OperationContext): ParameterRecord[] {
  const params: ParameterRecord[] = [];
  const seen = new Set<string>();
  forEachDescendant(context.handler.node, (node) => {
    if (!ts.isCallExpression(node)) return;
    if (!isTypedParamCall(node)) return;
    const location = TYPED_PARAM_METHODS.get(callMethodName(node));
    if (!location) return;
    const { typeNode, certainty = 'unknown' } = callTypeInfo(node);
    if (!typeNode) return;
    const type = context.checker.getTypeFromTypeNode(typeNode);
    const source = sourceFor(node, context);
    for (const property of context.checker.getPropertiesOfType(type)) {
      const key = `${location}:${property.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const declaration = property.valueDeclaration ?? property.declarations?.[0] ?? typeNode;
      const propertyType = context.checker.getTypeOfSymbolAtLocation(property, declaration);
      const resolved = resolveSchema(propertyType, property.name, declaration, context, certainty, `${location}_${property.name}`);
      params.push({
        name: property.name,
        location,
        required: location === 'path' ? true : !Boolean(property.flags & ts.SymbolFlags.Optional) && inferParameterRequired(propertyType),
        description: null,
        schema: parameterSchema(resolved.schema),
        provenance: provenanceSchema(resolved.schema, certainty, source, `Referenced from ${callMethodName(node)}()`),
      });
    }
  });
  return params;
}

function queryAndHeaderParameters(context: OperationContext, existing: ParameterRecord[] = []): ParameterRecord[] {
  const params: ParameterRecord[] = [];
  const seen = new Set(existing.map((param) => `${param.location}:${param.name}`));
  forEachDescendant(context.handler.node, (node) => {
    const source = sourceFor(node, context);
    let location: 'query' | 'header' | 'cookie' | null = null;
    let name = '';
    if (ts.isPropertyAccessExpression(node)) {
      const receiver = expressionText(node.expression);
      if (receiver === 'query' || receiver.endsWith('.query')) {
        location = 'query';
        name = node.name.text;
      } else if ((receiver === 'headers' || receiver.endsWith('.headers')) && node.name.text === 'get') {
        location = 'header';
      } else if ((receiver === 'cookies' || receiver.endsWith('.cookies')) && node.name.text === 'get') {
        location = 'cookie';
      }
    }
    if (ts.isElementAccessExpression(node) && node.argumentExpression && ts.isStringLiteral(node.argumentExpression)) {
      const receiver = expressionText(node.expression);
      if (receiver === 'query' || receiver.endsWith('.query')) {
        location = 'query';
        name = node.argumentExpression.text;
      }
    }
    if (!location) return;
    if (!name && ts.isCallExpression(node.parent)) {
      const literal = node.parent.arguments[0];
      if (literal && ts.isStringLiteral(literal)) name = literal.text;
    }
    if (!name) return;
    const key = `${location}:${name}`;
    if (seen.has(key)) return;
    seen.add(key);
    const getCall = (location === 'header' || location === 'cookie') && ts.isCallExpression(node.parent) && node.parent.expression === node ? node.parent : null;
    const typeNode = getCall ?? node;
    const type = context.checker.getTypeAtLocation(typeNode);
    const resolved = resolveSchema(type, name, typeNode, context, 'inferred', `${location}_${name}`);
    params.push({
      name,
      location,
      required: inferParameterRequired(type) && location === 'query',
      description: null,
      schema: resolved.schema,
      provenance: provenanceSchema(resolved.schema, 'inferred', source, 'Referenced from the handler body'),
    });
  });
  return params;
}

function callChain(node: ts.Expression): ts.CallExpression[] {
  const calls: ts.CallExpression[] = [];
  let current = unwrap(node);
  while (ts.isCallExpression(current)) {
    calls.push(current);
    if (!ts.isPropertyAccessExpression(current.expression)) break;
    current = unwrap(current.expression.expression);
  }
  return calls;
}

function numberFromNode(node: ts.Expression | undefined): number | undefined {
  if (!node) return undefined;
  const value = unwrap(node);
  if (ts.isNumericLiteral(value)) return Number(value.text);
  if (ts.isPrefixUnaryExpression(value) && value.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(value.operand)) return -Number(value.operand.text);
  return undefined;
}

function numberFromText(value: string): number | undefined {
  let text = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch >= '0' && ch <= '9') text += ch;
    else if (text) break;
  }
  return text ? Number(text) : undefined;
}

function stringFromNode(node: ts.Expression | undefined): string | undefined {
  if (!node) return undefined;
  const value = unwrap(node);
  return ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value) ? value.text : undefined;
}

function objectProperty(object: ts.ObjectLiteralExpression, name: string): ts.Expression | undefined {
  for (const property of object.properties) {
    if (ts.isPropertyAssignment(property) && identifierText(property.name) === name) return property.initializer;
    if (ts.isShorthandPropertyAssignment(property) && property.name.text === name) return property.name;
  }
  return undefined;
}

function primitiveOptionValue(node: ts.Expression): string | number | boolean | undefined {
  const value = unwrap(node);
  if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) return value.text;
  const numeric = numberFromNode(value);
  if (numeric !== undefined) return numeric;
  if (value.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (value.kind === ts.SyntaxKind.FalseKeyword) return false;
  return undefined;
}

function responseFromReturn(returnNode: ts.ReturnStatement, context: OperationContext): ResponseRecord | null {
  const expression = returnNode.expression;
  if (!expression) return null;
  const source = sourceFor(returnNode, context);
  const calls = callChain(expression);
  let status = 200;
  const statusTag = jsdocInfo(context.handler.node).tags.find((tag) => tag.tagName.text === 'status');
  const annotatedStatus = statusTag ? numberFromText(jsdocComment(statusTag.comment)) : undefined;
  if (annotatedStatus !== undefined) status = annotatedStatus;
  let contentType = 'application/json';
  let bodyNode: ts.Expression | undefined;
  let factoryFound = false;
  const headers: ResponseHeaderRecord[] = [];
  const cookies: CookieRuleRecord[] = [];

  for (const call of calls) {
    if (!ts.isPropertyAccessExpression(call.expression)) continue;
    const name = call.expression.name.text;
    if (name === 'json' || name === 'text' || name === 'html' || name === 'stream' || name === 'body') {
      factoryFound = true;
      contentType = name === 'json' ? 'application/json' : name === 'html' ? 'text/html' : name === 'text' ? 'text/plain' : 'application/octet-stream';
      bodyNode = call.arguments[0];
      const init = call.arguments[1];
      if (init && ts.isObjectLiteralExpression(init)) {
        const explicitStatus = numberFromNode(objectProperty(init, 'status'));
        if (explicitStatus !== undefined) status = explicitStatus;
      }
    }
    if (name === 'setStatus' || name === 'status') {
      const explicitStatus = numberFromNode(call.arguments[0]);
      if (explicitStatus !== undefined) status = explicitStatus;
    }
    if (name === 'redirect') {
      factoryFound = true;
      const receiver = ts.isPropertyAccessExpression(call.expression) ? expressionText(call.expression.expression) : '';
      status = numberFromNode(call.arguments[1]) ?? (receiver === 'VeskResponse' ? 307 : 302);
      contentType = 'text/plain';
    }
    if (name === 'setHeader' || name === 'header') {
      const headerName = stringFromNode(call.arguments[0]);
      if (headerName) {
        const headerType = call.arguments[1] ? context.checker.getTypeAtLocation(call.arguments[1]) : undefined;
        const resolved = headerType ? resolveSchema(headerType, headerName, call, context, 'inferred', `header_${headerName}`) : { schema: { type: 'string' }, ref: null };
        headers.push({
          name: headerName,
          description: null,
          schema: resolved.schema,
          provenance: provenanceSchema(resolved.schema, 'inferred', source, 'Header set in the handler'),
        });
      }
    }
    if (name === 'setCookie' || name === 'cookie') {
      const cookieName = stringFromNode(call.arguments[0]);
      if (cookieName) {
        const optionsNode = call.arguments[2];
        const options: Record<string, string | number | boolean> = {};
        if (optionsNode && ts.isObjectLiteralExpression(optionsNode)) {
          for (const property of optionsNode.properties) {
            if (!ts.isPropertyAssignment(property)) continue;
            const key = identifierText(property.name);
            if (key === 'value') continue;
            const value = primitiveOptionValue(property.initializer);
            if (value !== undefined) options[key] = value;
          }
        }
        const record = { ...options };
        cookies.push({
          name: cookieName,
          options: record,
          provenance: provenanceSchema(record, 'inferred', source, 'Cookie options only; value omitted'),
        });
      }
    }
  }

  let schema: SchemaNode = {};
  let schemaRef: string | null = null;
  let certainty: IntelligenceCertainty = 'unknown';
  if (bodyNode) {
    const type = context.checker.getTypeAtLocation(bodyNode);
    const resolved = resolveSchema(type, 'ResponseBody', bodyNode, context, 'inferred', 'ResponseBody');
    schema = resolved.schema;
    schemaRef = resolved.ref;
    certainty = 'inferred';
  } else if (!factoryFound) {
    const type = context.checker.getTypeAtLocation(expression);
    if (type && context.checker.typeToString(type) !== 'void' && context.checker.typeToString(type) !== 'never') {
      const resolved = resolveSchema(type, 'ResponseBody', expression, context, 'inferred', 'ResponseBody');
      schema = resolved.schema;
      schemaRef = resolved.ref;
      certainty = 'inferred';
    }
  }
  if (!bodyNode && !factoryFound && certainty === 'unknown') {
    context.diagnostics.push({
      code: 'VESK-DOCS-002',
      message: 'Response body type could not be resolved from this return statement.',
      severity: 'warning',
      source,
    });
  }
  return {
    status,
    description: status >= 200 && status < 300 ? 'Successful response' : `Response ${status}`,
    contentTypes: [contentType],
    headers,
    cookies,
    schema,
    schemaRef,
    provenance: provenanceSchema(schema, certainty, source, certainty === 'unknown' ? 'No response body source found' : undefined),
  };
}

function thrownResponse(call: ts.CallExpression, context: OperationContext): ResponseRecord | null {
  const name = expressionText(call.expression);
  let status: number | undefined;
  if (name === 'notFound') status = 404;
  else if (name === 'permanentRedirect') status = 308;
  else if (name === 'redirect') status = numberFromNode(call.arguments[1]) ?? 302;
  if (status === undefined) return null;
  return {
    status,
    description: status === 404 ? 'Not Found' : status === 308 ? 'Permanent Redirect' : `Response ${status}`,
    contentTypes: [],
    headers: [],
    cookies: [],
    schema: null,
    schemaRef: null,
    provenance: provenanceSchema(null, 'inferred', sourceFor(call, context), 'Thrown response helper'),
  };
}

function responses(context: OperationContext): ResponseRecord[] {
  const records: ResponseRecord[] = [];
  forEachDescendant(context.handler.node, (node) => {
    if (!ts.isReturnStatement(node)) return;
    let parent: ts.Node | undefined = node.parent;
    while (parent && parent !== context.handler.node) {
      if (ts.isFunctionLike(parent)) return;
      parent = parent.parent;
    }
    const record = responseFromReturn(node, context);
    if (record) records.push(record);
  });
  forEachDescendant(context.handler.node, (node) => {
    if (!ts.isCallExpression(node)) return;
    let parent: ts.Node | undefined = node.parent;
    while (parent && parent !== context.handler.node) {
      if (ts.isFunctionLike(parent)) return;
      parent = parent.parent;
    }
    const record = thrownResponse(node, context);
    if (record) records.push(record);
  });
  const unique = new Map<number | 'default', ResponseRecord>();
  for (const record of records) {
    if (!unique.has(record.status)) unique.set(record.status, record);
  }
  if (unique.size === 0) {
    const source = sourceFor(context.handler.node, context);
    unique.set(200, {
      status: 200,
      description: 'Successful response',
      contentTypes: [],
      headers: [],
      cookies: [],
      schema: null,
      schemaRef: null,
      provenance: provenanceSchema(null, 'unknown', source, 'No explicit response found'),
    });
  }
  return [...unique.values()];
}

function securityRequirements(context: OperationContext): { requirements: SecurityRequirementRecord[]; exempt: boolean } {
  const detection = detectSecurity(context.handler.node, context.sourceFile, { defaultScheme: context.defaultSecurityScheme });
  if (detection.public) return { requirements: [], exempt: true };
  return {
    requirements: dedupeSecurityRequirements([...context.inheritedSecurity, ...detection.requirements]),
    exempt: false,
  };
}

function pickRequestBody(context: OperationContext, bodies: RequestBodyRecord[]): RequestBodyRecord | null {
  if (bodies.length === 0) return null;
  const first = bodies[0];
  for (let i = 1; i < bodies.length; i++) {
    if (bodies[i].schemaRef !== first.schemaRef || bodies[i].contentType !== first.contentType) {
      const source = sourceFor(context.handler.node, context);
      return {
        ...first,
        provenance: provenanceSchema(first.schema, 'contradictory', source, 'Multiple distinct request body shapes found'),
      };
    }
  }
  return first;
}

function analyzeHandler(context: OperationContext): OperationRecord {
  const info = jsdocInfo(context.handler.node);
  const source = sourceFor(context.handler.node, context);
  const typed = typedParameters(context);
  const path = pathParameters(context, typed);
  const params = [...path, ...typed.filter((param) => param.location !== 'path'), ...queryAndHeaderParameters(context, [...path, ...typed])];
  const operationId = sanitizeId(`${context.route.fullPath}_${context.handler.method}`);
  const security = securityRequirements(context);
  return {
    id: operationId,
    method: context.handler.method,
    handler: context.handler.name,
    tags: operationTags(info.tags, context.routeTags),
    summary: info.summary,
    description: info.description,
    parameters: params,
    requestBody: pickRequestBody(context, requestBodies(context)),
    responses: responses(context),
    security: security.requirements,
    ...(security.exempt ? { securityExempt: true } : {}),
    middleware: info.tags
      .filter((tag) => tag.tagName.text === 'middleware')
      .map((tag) => jsdocComment(tag.comment))
      .filter((value) => value.length > 0),
    provenance: provenanceSchema(null, 'explicit', source),
  };
}

export function analyzeApiRoute(
  route: ApiRouteNode,
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
  registry: SchemaRegistry,
  projectRoot: string,
  diagnostics: IntelligenceDiagnostic[],
  inheritedSecurity: SecurityRequirementRecord[] = [],
  defaultSecurityScheme = 'sessionCookie',
): RouteRecord | null {
  if (!route.filePath) return null;
  const handlers = exportedHandlers(sourceFile);
  if (handlers.length === 0) return null;
  const source = sourceLocationFromNode(sourceFile) ?? { file: route.filePath, line: 1, column: 1 };
  const routeTags = routeDirectoryTags(route.fullPath);
  const operations = handlers.map((handler) =>
    analyzeHandler({ checker, registry, route, sourceFile, projectRoot, diagnostics, handler, routeTags, inheritedSecurity, defaultSecurityScheme }),
  );
  return {
    id: sanitizeId(route.fullPath),
    path: route.fullPath,
    openApiPath: openApiPath(`/api${route.fullPath === '/' ? '' : route.fullPath}`),
    sourceFile: route.filePath,
    sourceLocation: source,
    operations,
    provenance: provenanceSchema(null, 'explicit', source),
  };
}

export function flattenApiRoutes(roots: ApiRouteNode[]): ApiRouteNode[] {
  const routes: ApiRouteNode[] = [];
  const visit = (node: ApiRouteNode): void => {
    if (node.filePath) routes.push(node);
    for (const child of node.children) visit(child);
  };
  for (const root of roots) visit(root);
  return routes;
}
