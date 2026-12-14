var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/qrcode-generator/qrcode.js
var require_qrcode = __commonJS({
  "node_modules/qrcode-generator/qrcode.js"(exports, module) {
    var qrcode = (function() {
      var qrcode2 = function(typeNumber, errorCorrectionLevel) {
        var PAD0 = 236;
        var PAD1 = 17;
        var _typeNumber = typeNumber;
        var _errorCorrectionLevel = QRErrorCorrectionLevel[errorCorrectionLevel];
        var _modules = null;
        var _moduleCount = 0;
        var _dataCache = null;
        var _dataList = [];
        var _this = {};
        var makeImpl = function(test, maskPattern) {
          _moduleCount = _typeNumber * 4 + 17;
          _modules = (function(moduleCount) {
            var modules = new Array(moduleCount);
            for (var row = 0; row < moduleCount; row += 1) {
              modules[row] = new Array(moduleCount);
              for (var col = 0; col < moduleCount; col += 1) {
                modules[row][col] = null;
              }
            }
            return modules;
          })(_moduleCount);
          setupPositionProbePattern(0, 0);
          setupPositionProbePattern(_moduleCount - 7, 0);
          setupPositionProbePattern(0, _moduleCount - 7);
          setupPositionAdjustPattern();
          setupTimingPattern();
          setupTypeInfo(test, maskPattern);
          if (_typeNumber >= 7) {
            setupTypeNumber(test);
          }
          if (_dataCache == null) {
            _dataCache = createData(_typeNumber, _errorCorrectionLevel, _dataList);
          }
          mapData(_dataCache, maskPattern);
        };
        var setupPositionProbePattern = function(row, col) {
          for (var r = -1; r <= 7; r += 1) {
            if (row + r <= -1 || _moduleCount <= row + r) continue;
            for (var c = -1; c <= 7; c += 1) {
              if (col + c <= -1 || _moduleCount <= col + c) continue;
              if (0 <= r && r <= 6 && (c == 0 || c == 6) || 0 <= c && c <= 6 && (r == 0 || r == 6) || 2 <= r && r <= 4 && 2 <= c && c <= 4) {
                _modules[row + r][col + c] = true;
              } else {
                _modules[row + r][col + c] = false;
              }
            }
          }
        };
        var getBestMaskPattern = function() {
          var minLostPoint = 0;
          var pattern = 0;
          for (var i = 0; i < 8; i += 1) {
            makeImpl(true, i);
            var lostPoint = QRUtil.getLostPoint(_this);
            if (i == 0 || minLostPoint > lostPoint) {
              minLostPoint = lostPoint;
              pattern = i;
            }
          }
          return pattern;
        };
        var setupTimingPattern = function() {
          for (var r = 8; r < _moduleCount - 8; r += 1) {
            if (_modules[r][6] != null) {
              continue;
            }
            _modules[r][6] = r % 2 == 0;
          }
          for (var c = 8; c < _moduleCount - 8; c += 1) {
            if (_modules[6][c] != null) {
              continue;
            }
            _modules[6][c] = c % 2 == 0;
          }
        };
        var setupPositionAdjustPattern = function() {
          var pos = QRUtil.getPatternPosition(_typeNumber);
          for (var i = 0; i < pos.length; i += 1) {
            for (var j = 0; j < pos.length; j += 1) {
              var row = pos[i];
              var col = pos[j];
              if (_modules[row][col] != null) {
                continue;
              }
              for (var r = -2; r <= 2; r += 1) {
                for (var c = -2; c <= 2; c += 1) {
                  if (r == -2 || r == 2 || c == -2 || c == 2 || r == 0 && c == 0) {
                    _modules[row + r][col + c] = true;
                  } else {
                    _modules[row + r][col + c] = false;
                  }
                }
              }
            }
          }
        };
        var setupTypeNumber = function(test) {
          var bits = QRUtil.getBCHTypeNumber(_typeNumber);
          for (var i = 0; i < 18; i += 1) {
            var mod = !test && (bits >> i & 1) == 1;
            _modules[Math.floor(i / 3)][i % 3 + _moduleCount - 8 - 3] = mod;
          }
          for (var i = 0; i < 18; i += 1) {
            var mod = !test && (bits >> i & 1) == 1;
            _modules[i % 3 + _moduleCount - 8 - 3][Math.floor(i / 3)] = mod;
          }
        };
        var setupTypeInfo = function(test, maskPattern) {
          var data = _errorCorrectionLevel << 3 | maskPattern;
          var bits = QRUtil.getBCHTypeInfo(data);
          for (var i = 0; i < 15; i += 1) {
            var mod = !test && (bits >> i & 1) == 1;
            if (i < 6) {
              _modules[i][8] = mod;
            } else if (i < 8) {
              _modules[i + 1][8] = mod;
            } else {
              _modules[_moduleCount - 15 + i][8] = mod;
            }
          }
          for (var i = 0; i < 15; i += 1) {
            var mod = !test && (bits >> i & 1) == 1;
            if (i < 8) {
              _modules[8][_moduleCount - i - 1] = mod;
            } else if (i < 9) {
              _modules[8][15 - i - 1 + 1] = mod;
            } else {
              _modules[8][15 - i - 1] = mod;
            }
          }
          _modules[_moduleCount - 8][8] = !test;
        };
        var mapData = function(data, maskPattern) {
          var inc = -1;
          var row = _moduleCount - 1;
          var bitIndex = 7;
          var byteIndex = 0;
          var maskFunc = QRUtil.getMaskFunction(maskPattern);
          for (var col = _moduleCount - 1; col > 0; col -= 2) {
            if (col == 6) col -= 1;
            while (true) {
              for (var c = 0; c < 2; c += 1) {
                if (_modules[row][col - c] == null) {
                  var dark = false;
                  if (byteIndex < data.length) {
                    dark = (data[byteIndex] >>> bitIndex & 1) == 1;
                  }
                  var mask = maskFunc(row, col - c);
                  if (mask) {
                    dark = !dark;
                  }
                  _modules[row][col - c] = dark;
                  bitIndex -= 1;
                  if (bitIndex == -1) {
                    byteIndex += 1;
                    bitIndex = 7;
                  }
                }
              }
              row += inc;
              if (row < 0 || _moduleCount <= row) {
                row -= inc;
                inc = -inc;
                break;
              }
            }
          }
        };
        var createBytes = function(buffer, rsBlocks) {
          var offset = 0;
          var maxDcCount = 0;
          var maxEcCount = 0;
          var dcdata = new Array(rsBlocks.length);
          var ecdata = new Array(rsBlocks.length);
          for (var r = 0; r < rsBlocks.length; r += 1) {
            var dcCount = rsBlocks[r].dataCount;
            var ecCount = rsBlocks[r].totalCount - dcCount;
            maxDcCount = Math.max(maxDcCount, dcCount);
            maxEcCount = Math.max(maxEcCount, ecCount);
            dcdata[r] = new Array(dcCount);
            for (var i = 0; i < dcdata[r].length; i += 1) {
              dcdata[r][i] = 255 & buffer.getBuffer()[i + offset];
            }
            offset += dcCount;
            var rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
            var rawPoly = qrPolynomial(dcdata[r], rsPoly.getLength() - 1);
            var modPoly = rawPoly.mod(rsPoly);
            ecdata[r] = new Array(rsPoly.getLength() - 1);
            for (var i = 0; i < ecdata[r].length; i += 1) {
              var modIndex = i + modPoly.getLength() - ecdata[r].length;
              ecdata[r][i] = modIndex >= 0 ? modPoly.getAt(modIndex) : 0;
            }
          }
          var totalCodeCount = 0;
          for (var i = 0; i < rsBlocks.length; i += 1) {
            totalCodeCount += rsBlocks[i].totalCount;
          }
          var data = new Array(totalCodeCount);
          var index = 0;
          for (var i = 0; i < maxDcCount; i += 1) {
            for (var r = 0; r < rsBlocks.length; r += 1) {
              if (i < dcdata[r].length) {
                data[index] = dcdata[r][i];
                index += 1;
              }
            }
          }
          for (var i = 0; i < maxEcCount; i += 1) {
            for (var r = 0; r < rsBlocks.length; r += 1) {
              if (i < ecdata[r].length) {
                data[index] = ecdata[r][i];
                index += 1;
              }
            }
          }
          return data;
        };
        var createData = function(typeNumber2, errorCorrectionLevel2, dataList) {
          var rsBlocks = QRRSBlock.getRSBlocks(typeNumber2, errorCorrectionLevel2);
          var buffer = qrBitBuffer();
          for (var i = 0; i < dataList.length; i += 1) {
            var data = dataList[i];
            buffer.put(data.getMode(), 4);
            buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber2));
            data.write(buffer);
          }
          var totalDataCount = 0;
          for (var i = 0; i < rsBlocks.length; i += 1) {
            totalDataCount += rsBlocks[i].dataCount;
          }
          if (buffer.getLengthInBits() > totalDataCount * 8) {
            throw "code length overflow. (" + buffer.getLengthInBits() + ">" + totalDataCount * 8 + ")";
          }
          if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) {
            buffer.put(0, 4);
          }
          while (buffer.getLengthInBits() % 8 != 0) {
            buffer.putBit(false);
          }
          while (true) {
            if (buffer.getLengthInBits() >= totalDataCount * 8) {
              break;
            }
            buffer.put(PAD0, 8);
            if (buffer.getLengthInBits() >= totalDataCount * 8) {
              break;
            }
            buffer.put(PAD1, 8);
          }
          return createBytes(buffer, rsBlocks);
        };
        _this.addData = function(data, mode) {
          mode = mode || "Byte";
          var newData = null;
          switch (mode) {
            case "Numeric":
              newData = qrNumber(data);
              break;
            case "Alphanumeric":
              newData = qrAlphaNum(data);
              break;
            case "Byte":
              newData = qr8BitByte(data);
              break;
            case "Kanji":
              newData = qrKanji(data);
              break;
            default:
              throw "mode:" + mode;
          }
          _dataList.push(newData);
          _dataCache = null;
        };
        _this.isDark = function(row, col) {
          if (row < 0 || _moduleCount <= row || col < 0 || _moduleCount <= col) {
            throw row + "," + col;
          }
          return _modules[row][col];
        };
        _this.getModuleCount = function() {
          return _moduleCount;
        };
        _this.make = function() {
          if (_typeNumber < 1) {
            var typeNumber2 = 1;
            for (; typeNumber2 < 40; typeNumber2++) {
              var rsBlocks = QRRSBlock.getRSBlocks(typeNumber2, _errorCorrectionLevel);
              var buffer = qrBitBuffer();
              for (var i = 0; i < _dataList.length; i++) {
                var data = _dataList[i];
                buffer.put(data.getMode(), 4);
                buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber2));
                data.write(buffer);
              }
              var totalDataCount = 0;
              for (var i = 0; i < rsBlocks.length; i++) {
                totalDataCount += rsBlocks[i].dataCount;
              }
              if (buffer.getLengthInBits() <= totalDataCount * 8) {
                break;
              }
            }
            _typeNumber = typeNumber2;
          }
          makeImpl(false, getBestMaskPattern());
        };
        _this.createTableTag = function(cellSize, margin) {
          cellSize = cellSize || 2;
          margin = typeof margin == "undefined" ? cellSize * 4 : margin;
          var qrHtml = "";
          qrHtml += '<table style="';
          qrHtml += " border-width: 0px; border-style: none;";
          qrHtml += " border-collapse: collapse;";
          qrHtml += " padding: 0px; margin: " + margin + "px;";
          qrHtml += '">';
          qrHtml += "<tbody>";
          for (var r = 0; r < _this.getModuleCount(); r += 1) {
            qrHtml += "<tr>";
            for (var c = 0; c < _this.getModuleCount(); c += 1) {
              qrHtml += '<td style="';
              qrHtml += " border-width: 0px; border-style: none;";
              qrHtml += " border-collapse: collapse;";
              qrHtml += " padding: 0px; margin: 0px;";
              qrHtml += " width: " + cellSize + "px;";
              qrHtml += " height: " + cellSize + "px;";
              qrHtml += " background-color: ";
              qrHtml += _this.isDark(r, c) ? "#000000" : "#ffffff";
              qrHtml += ";";
              qrHtml += '"/>';
            }
            qrHtml += "</tr>";
          }
          qrHtml += "</tbody>";
          qrHtml += "</table>";
          return qrHtml;
        };
        _this.createSvgTag = function(cellSize, margin, alt, title) {
          var opts = {};
          if (typeof arguments[0] == "object") {
            opts = arguments[0];
            cellSize = opts.cellSize;
            margin = opts.margin;
            alt = opts.alt;
            title = opts.title;
          }
          cellSize = cellSize || 2;
          margin = typeof margin == "undefined" ? cellSize * 4 : margin;
          alt = typeof alt === "string" ? { text: alt } : alt || {};
          alt.text = alt.text || null;
          alt.id = alt.text ? alt.id || "qrcode-description" : null;
          title = typeof title === "string" ? { text: title } : title || {};
          title.text = title.text || null;
          title.id = title.text ? title.id || "qrcode-title" : null;
          var size = _this.getModuleCount() * cellSize + margin * 2;
          var c, mc, r, mr, qrSvg = "", rect;
          rect = "l" + cellSize + ",0 0," + cellSize + " -" + cellSize + ",0 0,-" + cellSize + "z ";
          qrSvg += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"';
          qrSvg += !opts.scalable ? ' width="' + size + 'px" height="' + size + 'px"' : "";
          qrSvg += ' viewBox="0 0 ' + size + " " + size + '" ';
          qrSvg += ' preserveAspectRatio="xMinYMin meet"';
          qrSvg += title.text || alt.text ? ' role="img" aria-labelledby="' + escapeXml([title.id, alt.id].join(" ").trim()) + '"' : "";
          qrSvg += ">";
          qrSvg += title.text ? '<title id="' + escapeXml(title.id) + '">' + escapeXml(title.text) + "</title>" : "";
          qrSvg += alt.text ? '<description id="' + escapeXml(alt.id) + '">' + escapeXml(alt.text) + "</description>" : "";
          qrSvg += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>';
          qrSvg += '<path d="';
          for (r = 0; r < _this.getModuleCount(); r += 1) {
            mr = r * cellSize + margin;
            for (c = 0; c < _this.getModuleCount(); c += 1) {
              if (_this.isDark(r, c)) {
                mc = c * cellSize + margin;
                qrSvg += "M" + mc + "," + mr + rect;
              }
            }
          }
          qrSvg += '" stroke="transparent" fill="black"/>';
          qrSvg += "</svg>";
          return qrSvg;
        };
        _this.createDataURL = function(cellSize, margin) {
          cellSize = cellSize || 2;
          margin = typeof margin == "undefined" ? cellSize * 4 : margin;
          var size = _this.getModuleCount() * cellSize + margin * 2;
          var min = margin;
          var max = size - margin;
          return createDataURL(size, size, function(x, y) {
            if (min <= x && x < max && min <= y && y < max) {
              var c = Math.floor((x - min) / cellSize);
              var r = Math.floor((y - min) / cellSize);
              return _this.isDark(r, c) ? 0 : 1;
            } else {
              return 1;
            }
          });
        };
        _this.createImgTag = function(cellSize, margin, alt) {
          cellSize = cellSize || 2;
          margin = typeof margin == "undefined" ? cellSize * 4 : margin;
          var size = _this.getModuleCount() * cellSize + margin * 2;
          var img = "";
          img += "<img";
          img += ' src="';
          img += _this.createDataURL(cellSize, margin);
          img += '"';
          img += ' width="';
          img += size;
          img += '"';
          img += ' height="';
          img += size;
          img += '"';
          if (alt) {
            img += ' alt="';
            img += escapeXml(alt);
            img += '"';
          }
          img += "/>";
          return img;
        };
        var escapeXml = function(s) {
          var escaped = "";
          for (var i = 0; i < s.length; i += 1) {
            var c = s.charAt(i);
            switch (c) {
              case "<":
                escaped += "&lt;";
                break;
              case ">":
                escaped += "&gt;";
                break;
              case "&":
                escaped += "&amp;";
                break;
              case '"':
                escaped += "&quot;";
                break;
              default:
                escaped += c;
                break;
            }
          }
          return escaped;
        };
        var _createHalfASCII = function(margin) {
          var cellSize = 1;
          margin = typeof margin == "undefined" ? cellSize * 2 : margin;
          var size = _this.getModuleCount() * cellSize + margin * 2;
          var min = margin;
          var max = size - margin;
          var y, x, r1, r2, p;
          var blocks = {
            "\u2588\u2588": "\u2588",
            "\u2588 ": "\u2580",
            " \u2588": "\u2584",
            "  ": " "
          };
          var blocksLastLineNoMargin = {
            "\u2588\u2588": "\u2580",
            "\u2588 ": "\u2580",
            " \u2588": " ",
            "  ": " "
          };
          var ascii = "";
          for (y = 0; y < size; y += 2) {
            r1 = Math.floor((y - min) / cellSize);
            r2 = Math.floor((y + 1 - min) / cellSize);
            for (x = 0; x < size; x += 1) {
              p = "\u2588";
              if (min <= x && x < max && min <= y && y < max && _this.isDark(r1, Math.floor((x - min) / cellSize))) {
                p = " ";
              }
              if (min <= x && x < max && min <= y + 1 && y + 1 < max && _this.isDark(r2, Math.floor((x - min) / cellSize))) {
                p += " ";
              } else {
                p += "\u2588";
              }
              ascii += margin < 1 && y + 1 >= max ? blocksLastLineNoMargin[p] : blocks[p];
            }
            ascii += "\n";
          }
          if (size % 2 && margin > 0) {
            return ascii.substring(0, ascii.length - size - 1) + Array(size + 1).join("\u2580");
          }
          return ascii.substring(0, ascii.length - 1);
        };
        _this.createASCII = function(cellSize, margin) {
          cellSize = cellSize || 1;
          if (cellSize < 2) {
            return _createHalfASCII(margin);
          }
          cellSize -= 1;
          margin = typeof margin == "undefined" ? cellSize * 2 : margin;
          var size = _this.getModuleCount() * cellSize + margin * 2;
          var min = margin;
          var max = size - margin;
          var y, x, r, p;
          var white = Array(cellSize + 1).join("\u2588\u2588");
          var black = Array(cellSize + 1).join("  ");
          var ascii = "";
          var line = "";
          for (y = 0; y < size; y += 1) {
            r = Math.floor((y - min) / cellSize);
            line = "";
            for (x = 0; x < size; x += 1) {
              p = 1;
              if (min <= x && x < max && min <= y && y < max && _this.isDark(r, Math.floor((x - min) / cellSize))) {
                p = 0;
              }
              line += p ? white : black;
            }
            for (r = 0; r < cellSize; r += 1) {
              ascii += line + "\n";
            }
          }
          return ascii.substring(0, ascii.length - 1);
        };
        _this.renderTo2dContext = function(context, cellSize) {
          cellSize = cellSize || 2;
          var length = _this.getModuleCount();
          for (var row = 0; row < length; row++) {
            for (var col = 0; col < length; col++) {
              context.fillStyle = _this.isDark(row, col) ? "black" : "white";
              context.fillRect(row * cellSize, col * cellSize, cellSize, cellSize);
            }
          }
        };
        return _this;
      };
      qrcode2.stringToBytesFuncs = {
        "default": function(s) {
          var bytes = [];
          for (var i = 0; i < s.length; i += 1) {
            var c = s.charCodeAt(i);
            bytes.push(c & 255);
          }
          return bytes;
        }
      };
      qrcode2.stringToBytes = qrcode2.stringToBytesFuncs["default"];
      qrcode2.createStringToBytes = function(unicodeData, numChars) {
        var unicodeMap = (function() {
          var bin = base64DecodeInputStream(unicodeData);
          var read = function() {
            var b = bin.read();
            if (b == -1) throw "eof";
            return b;
          };
          var count = 0;
          var unicodeMap2 = {};
          while (true) {
            var b0 = bin.read();
            if (b0 == -1) break;
            var b1 = read();
            var b2 = read();
            var b3 = read();
            var k = String.fromCharCode(b0 << 8 | b1);
            var v = b2 << 8 | b3;
            unicodeMap2[k] = v;
            count += 1;
          }
          if (count != numChars) {
            throw count + " != " + numChars;
          }
          return unicodeMap2;
        })();
        var unknownChar = "?".charCodeAt(0);
        return function(s) {
          var bytes = [];
          for (var i = 0; i < s.length; i += 1) {
            var c = s.charCodeAt(i);
            if (c < 128) {
              bytes.push(c);
            } else {
              var b = unicodeMap[s.charAt(i)];
              if (typeof b == "number") {
                if ((b & 255) == b) {
                  bytes.push(b);
                } else {
                  bytes.push(b >>> 8);
                  bytes.push(b & 255);
                }
              } else {
                bytes.push(unknownChar);
              }
            }
          }
          return bytes;
        };
      };
      var QRMode = {
        MODE_NUMBER: 1 << 0,
        MODE_ALPHA_NUM: 1 << 1,
        MODE_8BIT_BYTE: 1 << 2,
        MODE_KANJI: 1 << 3
      };
      var QRErrorCorrectionLevel = {
        L: 1,
        M: 0,
        Q: 3,
        H: 2
      };
      var QRMaskPattern = {
        PATTERN000: 0,
        PATTERN001: 1,
        PATTERN010: 2,
        PATTERN011: 3,
        PATTERN100: 4,
        PATTERN101: 5,
        PATTERN110: 6,
        PATTERN111: 7
      };
      var QRUtil = (function() {
        var PATTERN_POSITION_TABLE = [
          [],
          [6, 18],
          [6, 22],
          [6, 26],
          [6, 30],
          [6, 34],
          [6, 22, 38],
          [6, 24, 42],
          [6, 26, 46],
          [6, 28, 50],
          [6, 30, 54],
          [6, 32, 58],
          [6, 34, 62],
          [6, 26, 46, 66],
          [6, 26, 48, 70],
          [6, 26, 50, 74],
          [6, 30, 54, 78],
          [6, 30, 56, 82],
          [6, 30, 58, 86],
          [6, 34, 62, 90],
          [6, 28, 50, 72, 94],
          [6, 26, 50, 74, 98],
          [6, 30, 54, 78, 102],
          [6, 28, 54, 80, 106],
          [6, 32, 58, 84, 110],
          [6, 30, 58, 86, 114],
          [6, 34, 62, 90, 118],
          [6, 26, 50, 74, 98, 122],
          [6, 30, 54, 78, 102, 126],
          [6, 26, 52, 78, 104, 130],
          [6, 30, 56, 82, 108, 134],
          [6, 34, 60, 86, 112, 138],
          [6, 30, 58, 86, 114, 142],
          [6, 34, 62, 90, 118, 146],
          [6, 30, 54, 78, 102, 126, 150],
          [6, 24, 50, 76, 102, 128, 154],
          [6, 28, 54, 80, 106, 132, 158],
          [6, 32, 58, 84, 110, 136, 162],
          [6, 26, 54, 82, 110, 138, 166],
          [6, 30, 58, 86, 114, 142, 170]
        ];
        var G15 = 1 << 10 | 1 << 8 | 1 << 5 | 1 << 4 | 1 << 2 | 1 << 1 | 1 << 0;
        var G18 = 1 << 12 | 1 << 11 | 1 << 10 | 1 << 9 | 1 << 8 | 1 << 5 | 1 << 2 | 1 << 0;
        var G15_MASK = 1 << 14 | 1 << 12 | 1 << 10 | 1 << 4 | 1 << 1;
        var _this = {};
        var getBCHDigit = function(data) {
          var digit = 0;
          while (data != 0) {
            digit += 1;
            data >>>= 1;
          }
          return digit;
        };
        _this.getBCHTypeInfo = function(data) {
          var d = data << 10;
          while (getBCHDigit(d) - getBCHDigit(G15) >= 0) {
            d ^= G15 << getBCHDigit(d) - getBCHDigit(G15);
          }
          return (data << 10 | d) ^ G15_MASK;
        };
        _this.getBCHTypeNumber = function(data) {
          var d = data << 12;
          while (getBCHDigit(d) - getBCHDigit(G18) >= 0) {
            d ^= G18 << getBCHDigit(d) - getBCHDigit(G18);
          }
          return data << 12 | d;
        };
        _this.getPatternPosition = function(typeNumber) {
          return PATTERN_POSITION_TABLE[typeNumber - 1];
        };
        _this.getMaskFunction = function(maskPattern) {
          switch (maskPattern) {
            case QRMaskPattern.PATTERN000:
              return function(i, j) {
                return (i + j) % 2 == 0;
              };
            case QRMaskPattern.PATTERN001:
              return function(i, j) {
                return i % 2 == 0;
              };
            case QRMaskPattern.PATTERN010:
              return function(i, j) {
                return j % 3 == 0;
              };
            case QRMaskPattern.PATTERN011:
              return function(i, j) {
                return (i + j) % 3 == 0;
              };
            case QRMaskPattern.PATTERN100:
              return function(i, j) {
                return (Math.floor(i / 2) + Math.floor(j / 3)) % 2 == 0;
              };
            case QRMaskPattern.PATTERN101:
              return function(i, j) {
                return i * j % 2 + i * j % 3 == 0;
              };
            case QRMaskPattern.PATTERN110:
              return function(i, j) {
                return (i * j % 2 + i * j % 3) % 2 == 0;
              };
            case QRMaskPattern.PATTERN111:
              return function(i, j) {
                return (i * j % 3 + (i + j) % 2) % 2 == 0;
              };
            default:
              throw "bad maskPattern:" + maskPattern;
          }
        };
        _this.getErrorCorrectPolynomial = function(errorCorrectLength) {
          var a = qrPolynomial([1], 0);
          for (var i = 0; i < errorCorrectLength; i += 1) {
            a = a.multiply(qrPolynomial([1, QRMath.gexp(i)], 0));
          }
          return a;
        };
        _this.getLengthInBits = function(mode, type) {
          if (1 <= type && type < 10) {
            switch (mode) {
              case QRMode.MODE_NUMBER:
                return 10;
              case QRMode.MODE_ALPHA_NUM:
                return 9;
              case QRMode.MODE_8BIT_BYTE:
                return 8;
              case QRMode.MODE_KANJI:
                return 8;
              default:
                throw "mode:" + mode;
            }
          } else if (type < 27) {
            switch (mode) {
              case QRMode.MODE_NUMBER:
                return 12;
              case QRMode.MODE_ALPHA_NUM:
                return 11;
              case QRMode.MODE_8BIT_BYTE:
                return 16;
              case QRMode.MODE_KANJI:
                return 10;
              default:
                throw "mode:" + mode;
            }
          } else if (type < 41) {
            switch (mode) {
              case QRMode.MODE_NUMBER:
                return 14;
              case QRMode.MODE_ALPHA_NUM:
                return 13;
              case QRMode.MODE_8BIT_BYTE:
                return 16;
              case QRMode.MODE_KANJI:
                return 12;
              default:
                throw "mode:" + mode;
            }
          } else {
            throw "type:" + type;
          }
        };
        _this.getLostPoint = function(qrcode3) {
          var moduleCount = qrcode3.getModuleCount();
          var lostPoint = 0;
          for (var row = 0; row < moduleCount; row += 1) {
            for (var col = 0; col < moduleCount; col += 1) {
              var sameCount = 0;
              var dark = qrcode3.isDark(row, col);
              for (var r = -1; r <= 1; r += 1) {
                if (row + r < 0 || moduleCount <= row + r) {
                  continue;
                }
                for (var c = -1; c <= 1; c += 1) {
                  if (col + c < 0 || moduleCount <= col + c) {
                    continue;
                  }
                  if (r == 0 && c == 0) {
                    continue;
                  }
                  if (dark == qrcode3.isDark(row + r, col + c)) {
                    sameCount += 1;
                  }
                }
              }
              if (sameCount > 5) {
                lostPoint += 3 + sameCount - 5;
              }
            }
          }
          ;
          for (var row = 0; row < moduleCount - 1; row += 1) {
            for (var col = 0; col < moduleCount - 1; col += 1) {
              var count = 0;
              if (qrcode3.isDark(row, col)) count += 1;
              if (qrcode3.isDark(row + 1, col)) count += 1;
              if (qrcode3.isDark(row, col + 1)) count += 1;
              if (qrcode3.isDark(row + 1, col + 1)) count += 1;
              if (count == 0 || count == 4) {
                lostPoint += 3;
              }
            }
          }
          for (var row = 0; row < moduleCount; row += 1) {
            for (var col = 0; col < moduleCount - 6; col += 1) {
              if (qrcode3.isDark(row, col) && !qrcode3.isDark(row, col + 1) && qrcode3.isDark(row, col + 2) && qrcode3.isDark(row, col + 3) && qrcode3.isDark(row, col + 4) && !qrcode3.isDark(row, col + 5) && qrcode3.isDark(row, col + 6)) {
                lostPoint += 40;
              }
            }
          }
          for (var col = 0; col < moduleCount; col += 1) {
            for (var row = 0; row < moduleCount - 6; row += 1) {
              if (qrcode3.isDark(row, col) && !qrcode3.isDark(row + 1, col) && qrcode3.isDark(row + 2, col) && qrcode3.isDark(row + 3, col) && qrcode3.isDark(row + 4, col) && !qrcode3.isDark(row + 5, col) && qrcode3.isDark(row + 6, col)) {
                lostPoint += 40;
              }
            }
          }
          var darkCount = 0;
          for (var col = 0; col < moduleCount; col += 1) {
            for (var row = 0; row < moduleCount; row += 1) {
              if (qrcode3.isDark(row, col)) {
                darkCount += 1;
              }
            }
          }
          var ratio = Math.abs(100 * darkCount / moduleCount / moduleCount - 50) / 5;
          lostPoint += ratio * 10;
          return lostPoint;
        };
        return _this;
      })();
      var QRMath = (function() {
        var EXP_TABLE = new Array(256);
        var LOG_TABLE = new Array(256);
        for (var i = 0; i < 8; i += 1) {
          EXP_TABLE[i] = 1 << i;
        }
        for (var i = 8; i < 256; i += 1) {
          EXP_TABLE[i] = EXP_TABLE[i - 4] ^ EXP_TABLE[i - 5] ^ EXP_TABLE[i - 6] ^ EXP_TABLE[i - 8];
        }
        for (var i = 0; i < 255; i += 1) {
          LOG_TABLE[EXP_TABLE[i]] = i;
        }
        var _this = {};
        _this.glog = function(n) {
          if (n < 1) {
            throw "glog(" + n + ")";
          }
          return LOG_TABLE[n];
        };
        _this.gexp = function(n) {
          while (n < 0) {
            n += 255;
          }
          while (n >= 256) {
            n -= 255;
          }
          return EXP_TABLE[n];
        };
        return _this;
      })();
      function qrPolynomial(num, shift) {
        if (typeof num.length == "undefined") {
          throw num.length + "/" + shift;
        }
        var _num = (function() {
          var offset = 0;
          while (offset < num.length && num[offset] == 0) {
            offset += 1;
          }
          var _num2 = new Array(num.length - offset + shift);
          for (var i = 0; i < num.length - offset; i += 1) {
            _num2[i] = num[i + offset];
          }
          return _num2;
        })();
        var _this = {};
        _this.getAt = function(index) {
          return _num[index];
        };
        _this.getLength = function() {
          return _num.length;
        };
        _this.multiply = function(e) {
          var num2 = new Array(_this.getLength() + e.getLength() - 1);
          for (var i = 0; i < _this.getLength(); i += 1) {
            for (var j = 0; j < e.getLength(); j += 1) {
              num2[i + j] ^= QRMath.gexp(QRMath.glog(_this.getAt(i)) + QRMath.glog(e.getAt(j)));
            }
          }
          return qrPolynomial(num2, 0);
        };
        _this.mod = function(e) {
          if (_this.getLength() - e.getLength() < 0) {
            return _this;
          }
          var ratio = QRMath.glog(_this.getAt(0)) - QRMath.glog(e.getAt(0));
          var num2 = new Array(_this.getLength());
          for (var i = 0; i < _this.getLength(); i += 1) {
            num2[i] = _this.getAt(i);
          }
          for (var i = 0; i < e.getLength(); i += 1) {
            num2[i] ^= QRMath.gexp(QRMath.glog(e.getAt(i)) + ratio);
          }
          return qrPolynomial(num2, 0).mod(e);
        };
        return _this;
      }
      ;
      var QRRSBlock = (function() {
        var RS_BLOCK_TABLE = [
          // L
          // M
          // Q
          // H
          // 1
          [1, 26, 19],
          [1, 26, 16],
          [1, 26, 13],
          [1, 26, 9],
          // 2
          [1, 44, 34],
          [1, 44, 28],
          [1, 44, 22],
          [1, 44, 16],
          // 3
          [1, 70, 55],
          [1, 70, 44],
          [2, 35, 17],
          [2, 35, 13],
          // 4
          [1, 100, 80],
          [2, 50, 32],
          [2, 50, 24],
          [4, 25, 9],
          // 5
          [1, 134, 108],
          [2, 67, 43],
          [2, 33, 15, 2, 34, 16],
          [2, 33, 11, 2, 34, 12],
          // 6
          [2, 86, 68],
          [4, 43, 27],
          [4, 43, 19],
          [4, 43, 15],
          // 7
          [2, 98, 78],
          [4, 49, 31],
          [2, 32, 14, 4, 33, 15],
          [4, 39, 13, 1, 40, 14],
          // 8
          [2, 121, 97],
          [2, 60, 38, 2, 61, 39],
          [4, 40, 18, 2, 41, 19],
          [4, 40, 14, 2, 41, 15],
          // 9
          [2, 146, 116],
          [3, 58, 36, 2, 59, 37],
          [4, 36, 16, 4, 37, 17],
          [4, 36, 12, 4, 37, 13],
          // 10
          [2, 86, 68, 2, 87, 69],
          [4, 69, 43, 1, 70, 44],
          [6, 43, 19, 2, 44, 20],
          [6, 43, 15, 2, 44, 16],
          // 11
          [4, 101, 81],
          [1, 80, 50, 4, 81, 51],
          [4, 50, 22, 4, 51, 23],
          [3, 36, 12, 8, 37, 13],
          // 12
          [2, 116, 92, 2, 117, 93],
          [6, 58, 36, 2, 59, 37],
          [4, 46, 20, 6, 47, 21],
          [7, 42, 14, 4, 43, 15],
          // 13
          [4, 133, 107],
          [8, 59, 37, 1, 60, 38],
          [8, 44, 20, 4, 45, 21],
          [12, 33, 11, 4, 34, 12],
          // 14
          [3, 145, 115, 1, 146, 116],
          [4, 64, 40, 5, 65, 41],
          [11, 36, 16, 5, 37, 17],
          [11, 36, 12, 5, 37, 13],
          // 15
          [5, 109, 87, 1, 110, 88],
          [5, 65, 41, 5, 66, 42],
          [5, 54, 24, 7, 55, 25],
          [11, 36, 12, 7, 37, 13],
          // 16
          [5, 122, 98, 1, 123, 99],
          [7, 73, 45, 3, 74, 46],
          [15, 43, 19, 2, 44, 20],
          [3, 45, 15, 13, 46, 16],
          // 17
          [1, 135, 107, 5, 136, 108],
          [10, 74, 46, 1, 75, 47],
          [1, 50, 22, 15, 51, 23],
          [2, 42, 14, 17, 43, 15],
          // 18
          [5, 150, 120, 1, 151, 121],
          [9, 69, 43, 4, 70, 44],
          [17, 50, 22, 1, 51, 23],
          [2, 42, 14, 19, 43, 15],
          // 19
          [3, 141, 113, 4, 142, 114],
          [3, 70, 44, 11, 71, 45],
          [17, 47, 21, 4, 48, 22],
          [9, 39, 13, 16, 40, 14],
          // 20
          [3, 135, 107, 5, 136, 108],
          [3, 67, 41, 13, 68, 42],
          [15, 54, 24, 5, 55, 25],
          [15, 43, 15, 10, 44, 16],
          // 21
          [4, 144, 116, 4, 145, 117],
          [17, 68, 42],
          [17, 50, 22, 6, 51, 23],
          [19, 46, 16, 6, 47, 17],
          // 22
          [2, 139, 111, 7, 140, 112],
          [17, 74, 46],
          [7, 54, 24, 16, 55, 25],
          [34, 37, 13],
          // 23
          [4, 151, 121, 5, 152, 122],
          [4, 75, 47, 14, 76, 48],
          [11, 54, 24, 14, 55, 25],
          [16, 45, 15, 14, 46, 16],
          // 24
          [6, 147, 117, 4, 148, 118],
          [6, 73, 45, 14, 74, 46],
          [11, 54, 24, 16, 55, 25],
          [30, 46, 16, 2, 47, 17],
          // 25
          [8, 132, 106, 4, 133, 107],
          [8, 75, 47, 13, 76, 48],
          [7, 54, 24, 22, 55, 25],
          [22, 45, 15, 13, 46, 16],
          // 26
          [10, 142, 114, 2, 143, 115],
          [19, 74, 46, 4, 75, 47],
          [28, 50, 22, 6, 51, 23],
          [33, 46, 16, 4, 47, 17],
          // 27
          [8, 152, 122, 4, 153, 123],
          [22, 73, 45, 3, 74, 46],
          [8, 53, 23, 26, 54, 24],
          [12, 45, 15, 28, 46, 16],
          // 28
          [3, 147, 117, 10, 148, 118],
          [3, 73, 45, 23, 74, 46],
          [4, 54, 24, 31, 55, 25],
          [11, 45, 15, 31, 46, 16],
          // 29
          [7, 146, 116, 7, 147, 117],
          [21, 73, 45, 7, 74, 46],
          [1, 53, 23, 37, 54, 24],
          [19, 45, 15, 26, 46, 16],
          // 30
          [5, 145, 115, 10, 146, 116],
          [19, 75, 47, 10, 76, 48],
          [15, 54, 24, 25, 55, 25],
          [23, 45, 15, 25, 46, 16],
          // 31
          [13, 145, 115, 3, 146, 116],
          [2, 74, 46, 29, 75, 47],
          [42, 54, 24, 1, 55, 25],
          [23, 45, 15, 28, 46, 16],
          // 32
          [17, 145, 115],
          [10, 74, 46, 23, 75, 47],
          [10, 54, 24, 35, 55, 25],
          [19, 45, 15, 35, 46, 16],
          // 33
          [17, 145, 115, 1, 146, 116],
          [14, 74, 46, 21, 75, 47],
          [29, 54, 24, 19, 55, 25],
          [11, 45, 15, 46, 46, 16],
          // 34
          [13, 145, 115, 6, 146, 116],
          [14, 74, 46, 23, 75, 47],
          [44, 54, 24, 7, 55, 25],
          [59, 46, 16, 1, 47, 17],
          // 35
          [12, 151, 121, 7, 152, 122],
          [12, 75, 47, 26, 76, 48],
          [39, 54, 24, 14, 55, 25],
          [22, 45, 15, 41, 46, 16],
          // 36
          [6, 151, 121, 14, 152, 122],
          [6, 75, 47, 34, 76, 48],
          [46, 54, 24, 10, 55, 25],
          [2, 45, 15, 64, 46, 16],
          // 37
          [17, 152, 122, 4, 153, 123],
          [29, 74, 46, 14, 75, 47],
          [49, 54, 24, 10, 55, 25],
          [24, 45, 15, 46, 46, 16],
          // 38
          [4, 152, 122, 18, 153, 123],
          [13, 74, 46, 32, 75, 47],
          [48, 54, 24, 14, 55, 25],
          [42, 45, 15, 32, 46, 16],
          // 39
          [20, 147, 117, 4, 148, 118],
          [40, 75, 47, 7, 76, 48],
          [43, 54, 24, 22, 55, 25],
          [10, 45, 15, 67, 46, 16],
          // 40
          [19, 148, 118, 6, 149, 119],
          [18, 75, 47, 31, 76, 48],
          [34, 54, 24, 34, 55, 25],
          [20, 45, 15, 61, 46, 16]
        ];
        var qrRSBlock = function(totalCount, dataCount) {
          var _this2 = {};
          _this2.totalCount = totalCount;
          _this2.dataCount = dataCount;
          return _this2;
        };
        var _this = {};
        var getRsBlockTable = function(typeNumber, errorCorrectionLevel) {
          switch (errorCorrectionLevel) {
            case QRErrorCorrectionLevel.L:
              return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
            case QRErrorCorrectionLevel.M:
              return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
            case QRErrorCorrectionLevel.Q:
              return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
            case QRErrorCorrectionLevel.H:
              return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
            default:
              return void 0;
          }
        };
        _this.getRSBlocks = function(typeNumber, errorCorrectionLevel) {
          var rsBlock = getRsBlockTable(typeNumber, errorCorrectionLevel);
          if (typeof rsBlock == "undefined") {
            throw "bad rs block @ typeNumber:" + typeNumber + "/errorCorrectionLevel:" + errorCorrectionLevel;
          }
          var length = rsBlock.length / 3;
          var list = [];
          for (var i = 0; i < length; i += 1) {
            var count = rsBlock[i * 3 + 0];
            var totalCount = rsBlock[i * 3 + 1];
            var dataCount = rsBlock[i * 3 + 2];
            for (var j = 0; j < count; j += 1) {
              list.push(qrRSBlock(totalCount, dataCount));
            }
          }
          return list;
        };
        return _this;
      })();
      var qrBitBuffer = function() {
        var _buffer = [];
        var _length = 0;
        var _this = {};
        _this.getBuffer = function() {
          return _buffer;
        };
        _this.getAt = function(index) {
          var bufIndex = Math.floor(index / 8);
          return (_buffer[bufIndex] >>> 7 - index % 8 & 1) == 1;
        };
        _this.put = function(num, length) {
          for (var i = 0; i < length; i += 1) {
            _this.putBit((num >>> length - i - 1 & 1) == 1);
          }
        };
        _this.getLengthInBits = function() {
          return _length;
        };
        _this.putBit = function(bit) {
          var bufIndex = Math.floor(_length / 8);
          if (_buffer.length <= bufIndex) {
            _buffer.push(0);
          }
          if (bit) {
            _buffer[bufIndex] |= 128 >>> _length % 8;
          }
          _length += 1;
        };
        return _this;
      };
      var qrNumber = function(data) {
        var _mode = QRMode.MODE_NUMBER;
        var _data = data;
        var _this = {};
        _this.getMode = function() {
          return _mode;
        };
        _this.getLength = function(buffer) {
          return _data.length;
        };
        _this.write = function(buffer) {
          var data2 = _data;
          var i = 0;
          while (i + 2 < data2.length) {
            buffer.put(strToNum(data2.substring(i, i + 3)), 10);
            i += 3;
          }
          if (i < data2.length) {
            if (data2.length - i == 1) {
              buffer.put(strToNum(data2.substring(i, i + 1)), 4);
            } else if (data2.length - i == 2) {
              buffer.put(strToNum(data2.substring(i, i + 2)), 7);
            }
          }
        };
        var strToNum = function(s) {
          var num = 0;
          for (var i = 0; i < s.length; i += 1) {
            num = num * 10 + chatToNum(s.charAt(i));
          }
          return num;
        };
        var chatToNum = function(c) {
          if ("0" <= c && c <= "9") {
            return c.charCodeAt(0) - "0".charCodeAt(0);
          }
          throw "illegal char :" + c;
        };
        return _this;
      };
      var qrAlphaNum = function(data) {
        var _mode = QRMode.MODE_ALPHA_NUM;
        var _data = data;
        var _this = {};
        _this.getMode = function() {
          return _mode;
        };
        _this.getLength = function(buffer) {
          return _data.length;
        };
        _this.write = function(buffer) {
          var s = _data;
          var i = 0;
          while (i + 1 < s.length) {
            buffer.put(
              getCode(s.charAt(i)) * 45 + getCode(s.charAt(i + 1)),
              11
            );
            i += 2;
          }
          if (i < s.length) {
            buffer.put(getCode(s.charAt(i)), 6);
          }
        };
        var getCode = function(c) {
          if ("0" <= c && c <= "9") {
            return c.charCodeAt(0) - "0".charCodeAt(0);
          } else if ("A" <= c && c <= "Z") {
            return c.charCodeAt(0) - "A".charCodeAt(0) + 10;
          } else {
            switch (c) {
              case " ":
                return 36;
              case "$":
                return 37;
              case "%":
                return 38;
              case "*":
                return 39;
              case "+":
                return 40;
              case "-":
                return 41;
              case ".":
                return 42;
              case "/":
                return 43;
              case ":":
                return 44;
              default:
                throw "illegal char :" + c;
            }
          }
        };
        return _this;
      };
      var qr8BitByte = function(data) {
        var _mode = QRMode.MODE_8BIT_BYTE;
        var _data = data;
        var _bytes = qrcode2.stringToBytes(data);
        var _this = {};
        _this.getMode = function() {
          return _mode;
        };
        _this.getLength = function(buffer) {
          return _bytes.length;
        };
        _this.write = function(buffer) {
          for (var i = 0; i < _bytes.length; i += 1) {
            buffer.put(_bytes[i], 8);
          }
        };
        return _this;
      };
      var qrKanji = function(data) {
        var _mode = QRMode.MODE_KANJI;
        var _data = data;
        var stringToBytes = qrcode2.stringToBytesFuncs["SJIS"];
        if (!stringToBytes) {
          throw "sjis not supported.";
        }
        !(function(c, code) {
          var test = stringToBytes(c);
          if (test.length != 2 || (test[0] << 8 | test[1]) != code) {
            throw "sjis not supported.";
          }
        })("\u53CB", 38726);
        var _bytes = stringToBytes(data);
        var _this = {};
        _this.getMode = function() {
          return _mode;
        };
        _this.getLength = function(buffer) {
          return ~~(_bytes.length / 2);
        };
        _this.write = function(buffer) {
          var data2 = _bytes;
          var i = 0;
          while (i + 1 < data2.length) {
            var c = (255 & data2[i]) << 8 | 255 & data2[i + 1];
            if (33088 <= c && c <= 40956) {
              c -= 33088;
            } else if (57408 <= c && c <= 60351) {
              c -= 49472;
            } else {
              throw "illegal char at " + (i + 1) + "/" + c;
            }
            c = (c >>> 8 & 255) * 192 + (c & 255);
            buffer.put(c, 13);
            i += 2;
          }
          if (i < data2.length) {
            throw "illegal char at " + (i + 1);
          }
        };
        return _this;
      };
      var byteArrayOutputStream = function() {
        var _bytes = [];
        var _this = {};
        _this.writeByte = function(b) {
          _bytes.push(b & 255);
        };
        _this.writeShort = function(i) {
          _this.writeByte(i);
          _this.writeByte(i >>> 8);
        };
        _this.writeBytes = function(b, off, len) {
          off = off || 0;
          len = len || b.length;
          for (var i = 0; i < len; i += 1) {
            _this.writeByte(b[i + off]);
          }
        };
        _this.writeString = function(s) {
          for (var i = 0; i < s.length; i += 1) {
            _this.writeByte(s.charCodeAt(i));
          }
        };
        _this.toByteArray = function() {
          return _bytes;
        };
        _this.toString = function() {
          var s = "";
          s += "[";
          for (var i = 0; i < _bytes.length; i += 1) {
            if (i > 0) {
              s += ",";
            }
            s += _bytes[i];
          }
          s += "]";
          return s;
        };
        return _this;
      };
      var base64EncodeOutputStream = function() {
        var _buffer = 0;
        var _buflen = 0;
        var _length = 0;
        var _base64 = "";
        var _this = {};
        var writeEncoded = function(b) {
          _base64 += String.fromCharCode(encode(b & 63));
        };
        var encode = function(n) {
          if (n < 0) {
          } else if (n < 26) {
            return 65 + n;
          } else if (n < 52) {
            return 97 + (n - 26);
          } else if (n < 62) {
            return 48 + (n - 52);
          } else if (n == 62) {
            return 43;
          } else if (n == 63) {
            return 47;
          }
          throw "n:" + n;
        };
        _this.writeByte = function(n) {
          _buffer = _buffer << 8 | n & 255;
          _buflen += 8;
          _length += 1;
          while (_buflen >= 6) {
            writeEncoded(_buffer >>> _buflen - 6);
            _buflen -= 6;
          }
        };
        _this.flush = function() {
          if (_buflen > 0) {
            writeEncoded(_buffer << 6 - _buflen);
            _buffer = 0;
            _buflen = 0;
          }
          if (_length % 3 != 0) {
            var padlen = 3 - _length % 3;
            for (var i = 0; i < padlen; i += 1) {
              _base64 += "=";
            }
          }
        };
        _this.toString = function() {
          return _base64;
        };
        return _this;
      };
      var base64DecodeInputStream = function(str) {
        var _str = str;
        var _pos = 0;
        var _buffer = 0;
        var _buflen = 0;
        var _this = {};
        _this.read = function() {
          while (_buflen < 8) {
            if (_pos >= _str.length) {
              if (_buflen == 0) {
                return -1;
              }
              throw "unexpected end of file./" + _buflen;
            }
            var c = _str.charAt(_pos);
            _pos += 1;
            if (c == "=") {
              _buflen = 0;
              return -1;
            } else if (c.match(/^\s$/)) {
              continue;
            }
            _buffer = _buffer << 6 | decode(c.charCodeAt(0));
            _buflen += 6;
          }
          var n = _buffer >>> _buflen - 8 & 255;
          _buflen -= 8;
          return n;
        };
        var decode = function(c) {
          if (65 <= c && c <= 90) {
            return c - 65;
          } else if (97 <= c && c <= 122) {
            return c - 97 + 26;
          } else if (48 <= c && c <= 57) {
            return c - 48 + 52;
          } else if (c == 43) {
            return 62;
          } else if (c == 47) {
            return 63;
          } else {
            throw "c:" + c;
          }
        };
        return _this;
      };
      var gifImage = function(width, height) {
        var _width = width;
        var _height = height;
        var _data = new Array(width * height);
        var _this = {};
        _this.setPixel = function(x, y, pixel) {
          _data[y * _width + x] = pixel;
        };
        _this.write = function(out) {
          out.writeString("GIF87a");
          out.writeShort(_width);
          out.writeShort(_height);
          out.writeByte(128);
          out.writeByte(0);
          out.writeByte(0);
          out.writeByte(0);
          out.writeByte(0);
          out.writeByte(0);
          out.writeByte(255);
          out.writeByte(255);
          out.writeByte(255);
          out.writeString(",");
          out.writeShort(0);
          out.writeShort(0);
          out.writeShort(_width);
          out.writeShort(_height);
          out.writeByte(0);
          var lzwMinCodeSize = 2;
          var raster = getLZWRaster(lzwMinCodeSize);
          out.writeByte(lzwMinCodeSize);
          var offset = 0;
          while (raster.length - offset > 255) {
            out.writeByte(255);
            out.writeBytes(raster, offset, 255);
            offset += 255;
          }
          out.writeByte(raster.length - offset);
          out.writeBytes(raster, offset, raster.length - offset);
          out.writeByte(0);
          out.writeString(";");
        };
        var bitOutputStream = function(out) {
          var _out = out;
          var _bitLength = 0;
          var _bitBuffer = 0;
          var _this2 = {};
          _this2.write = function(data, length) {
            if (data >>> length != 0) {
              throw "length over";
            }
            while (_bitLength + length >= 8) {
              _out.writeByte(255 & (data << _bitLength | _bitBuffer));
              length -= 8 - _bitLength;
              data >>>= 8 - _bitLength;
              _bitBuffer = 0;
              _bitLength = 0;
            }
            _bitBuffer = data << _bitLength | _bitBuffer;
            _bitLength = _bitLength + length;
          };
          _this2.flush = function() {
            if (_bitLength > 0) {
              _out.writeByte(_bitBuffer);
            }
          };
          return _this2;
        };
        var getLZWRaster = function(lzwMinCodeSize) {
          var clearCode = 1 << lzwMinCodeSize;
          var endCode = (1 << lzwMinCodeSize) + 1;
          var bitLength = lzwMinCodeSize + 1;
          var table = lzwTable();
          for (var i = 0; i < clearCode; i += 1) {
            table.add(String.fromCharCode(i));
          }
          table.add(String.fromCharCode(clearCode));
          table.add(String.fromCharCode(endCode));
          var byteOut = byteArrayOutputStream();
          var bitOut = bitOutputStream(byteOut);
          bitOut.write(clearCode, bitLength);
          var dataIndex = 0;
          var s = String.fromCharCode(_data[dataIndex]);
          dataIndex += 1;
          while (dataIndex < _data.length) {
            var c = String.fromCharCode(_data[dataIndex]);
            dataIndex += 1;
            if (table.contains(s + c)) {
              s = s + c;
            } else {
              bitOut.write(table.indexOf(s), bitLength);
              if (table.size() < 4095) {
                if (table.size() == 1 << bitLength) {
                  bitLength += 1;
                }
                table.add(s + c);
              }
              s = c;
            }
          }
          bitOut.write(table.indexOf(s), bitLength);
          bitOut.write(endCode, bitLength);
          bitOut.flush();
          return byteOut.toByteArray();
        };
        var lzwTable = function() {
          var _map = {};
          var _size = 0;
          var _this2 = {};
          _this2.add = function(key) {
            if (_this2.contains(key)) {
              throw "dup key:" + key;
            }
            _map[key] = _size;
            _size += 1;
          };
          _this2.size = function() {
            return _size;
          };
          _this2.indexOf = function(key) {
            return _map[key];
          };
          _this2.contains = function(key) {
            return typeof _map[key] != "undefined";
          };
          return _this2;
        };
        return _this;
      };
      var createDataURL = function(width, height, getPixel) {
        var gif = gifImage(width, height);
        for (var y = 0; y < height; y += 1) {
          for (var x = 0; x < width; x += 1) {
            gif.setPixel(x, y, getPixel(x, y));
          }
        }
        var b = byteArrayOutputStream();
        gif.write(b);
        var base64 = base64EncodeOutputStream();
        var bytes = b.toByteArray();
        for (var i = 0; i < bytes.length; i += 1) {
          base64.writeByte(bytes[i]);
        }
        base64.flush();
        return "data:image/gif;base64," + base64;
      };
      return qrcode2;
    })();
    !(function() {
      qrcode.stringToBytesFuncs["UTF-8"] = function(s) {
        function toUTF8Array(str) {
          var utf8 = [];
          for (var i = 0; i < str.length; i++) {
            var charcode = str.charCodeAt(i);
            if (charcode < 128) utf8.push(charcode);
            else if (charcode < 2048) {
              utf8.push(
                192 | charcode >> 6,
                128 | charcode & 63
              );
            } else if (charcode < 55296 || charcode >= 57344) {
              utf8.push(
                224 | charcode >> 12,
                128 | charcode >> 6 & 63,
                128 | charcode & 63
              );
            } else {
              i++;
              charcode = 65536 + ((charcode & 1023) << 10 | str.charCodeAt(i) & 1023);
              utf8.push(
                240 | charcode >> 18,
                128 | charcode >> 12 & 63,
                128 | charcode >> 6 & 63,
                128 | charcode & 63
              );
            }
          }
          return utf8;
        }
        return toUTF8Array(s);
      };
    })();
    (function(factory) {
      if (typeof define === "function" && define.amd) {
        define([], factory);
      } else if (typeof exports === "object") {
        module.exports = factory();
      }
    })(function() {
      return qrcode;
    });
  }
});

// node_modules/vesk-qr/dist/errors.js
var QRError = class extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.name = "QRError";
    this.code = code;
  }
};
var QREncodingError = class extends QRError {
  constructor(message) {
    super("QR_ENCODING_ERROR", message);
    this.name = "QREncodingError";
  }
};
var ScanReliabilityError = class extends QRError {
  decoded;
  constructor(message, decoded) {
    super("QR_SCAN_RELIABILITY_ERROR", message);
    this.decoded = decoded;
    this.name = "ScanReliabilityError";
  }
};
var InvalidConfigError = class extends QRError {
  constructor(message) {
    super("QR_INVALID_CONFIG", message);
    this.name = "InvalidConfigError";
  }
};
var CanvasUnavailableError = class extends QRError {
  constructor(message) {
    super("QR_CANVAS_UNAVAILABLE", message ?? "Canvas is not available in this environment. Install the `canvas` package for Node raster export, or use SVG/PDF output instead.");
    this.name = "CanvasUnavailableError";
  }
};

// node_modules/vesk-qr/dist/encoding/qr-encoder.js
var qrcodeGenerator = null;
async function loadQrcodeGenerator() {
  if (qrcodeGenerator !== null)
    return qrcodeGenerator;
  try {
    const mod = await Promise.resolve().then(() => __toESM(require_qrcode(), 1));
    qrcodeGenerator = mod.default || mod;
  } catch {
    qrcodeGenerator = null;
  }
  return qrcodeGenerator;
}
async function getQrcode() {
  return loadQrcodeGenerator();
}
function classifyCell(row, col, size, version) {
  const finderSize = 7;
  const isInFinder = row < finderSize && col < finderSize || // top-left
  row < finderSize && col >= size - finderSize || // top-right
  row >= size - finderSize && col < finderSize;
  if (isInFinder) {
    return "finder";
  }
  if (row === 6 && col > finderSize && col < size - finderSize)
    return "timing";
  if (col === 6 && row > finderSize && row < size - finderSize)
    return "timing";
  if (isAlignmentPosition(row, col, size, version))
    return "alignment";
  if (isFormatInfoArea(row, col, size))
    return "format";
  if (isVersionInfoArea(row, col, size, version))
    return "version";
  return "data";
}
function isAlignmentPosition(row, col, size, version) {
  if (row < 9 || col < 9)
    return false;
  if (row >= size - 8 || col >= size - 8)
    return false;
  const spacing = version >= 2 ? 4 : 0;
  if (spacing > 0 && row % spacing === 0 && col % spacing === 0) {
    if (row !== 6 && col !== 6)
      return true;
  }
  return false;
}
function isFormatInfoArea(row, col, size) {
  if (row === 8 && col < size - 8)
    return true;
  if (col === 8 && row < size - 8)
    return true;
  if (row === size - 8 && col < 8)
    return true;
  if (col === size - 8 && row < 8)
    return true;
  return false;
}
function isVersionInfoArea(row, col, size, version) {
  if (version < 7)
    return false;
  if (row < 6 && col >= size - 11 && col < size - 8)
    return true;
  if (col < 6 && row >= size - 11 && row < size - 8)
    return true;
  return false;
}
function inferVersionFromSize(size) {
  return (size - 17) / 4;
}
async function encodeRaw(options) {
  let typeNumber = 0;
  if (options.version !== void 0) {
    typeNumber = options.version;
  }
  const generator = await getQrcode();
  if (generator === null) {
    throw new QREncodingError("Failed to create QR code instance: qrcode-generator could not be loaded.");
  }
  const qr = generator(typeNumber, options.errorCorrection);
  try {
    qr.addData(options.data);
    qr.make();
  } catch (err) {
    throw new QREncodingError(err instanceof Error ? `QR encoding failed: ${err.message}` : "QR encoding failed with unknown error.");
  }
  const moduleCount = qr.getModuleCount();
  const modules = [];
  for (let r = 0; r < moduleCount; r++) {
    const row = [];
    for (let c = 0; c < moduleCount; c++) {
      row.push(qr.isDark(r, c));
    }
    modules.push(row);
  }
  const version = options.version || inferVersionFromSize(moduleCount);
  return {
    modules,
    size: moduleCount,
    version,
    errorCorrection: options.errorCorrection
  };
}
async function encodePayload(options) {
  const ec = options.errorCorrection ?? "H";
  const raw = await encodeRaw({
    data: options.data,
    errorCorrection: ec,
    version: options.version
  });
  const { modules, size, version, errorCorrection } = raw;
  const moduleCount = size;
  const QUIET_ZONE = 4;
  const totalSize = size + QUIET_ZONE * 2;
  const cells = [];
  const matrix = [];
  for (let r = 0; r < totalSize; r++) {
    const cellRow = [];
    const matrixRow = [];
    for (let c = 0; c < totalSize; c++) {
      if (r < QUIET_ZONE || r >= totalSize - QUIET_ZONE || c < QUIET_ZONE || c >= totalSize - QUIET_ZONE) {
        cellRow.push({
          row: r,
          col: c,
          isDark: false,
          type: "quiet",
          isFunctional: false
        });
        matrixRow.push(false);
        continue;
      }
      const mRow = r - QUIET_ZONE;
      const mCol = c - QUIET_ZONE;
      const isDark = modules[mRow]?.[mCol] ?? false;
      const type = classifyCell(mRow, mCol, size, version);
      const isFunctional = type !== "data" && type !== "quiet";
      cellRow.push({
        row: r,
        col: c,
        isDark,
        type,
        isFunctional
      });
      matrixRow.push(isDark);
    }
    cells.push(cellRow);
    matrix.push(matrixRow);
  }
  let dataModules = 0;
  for (const row of cells) {
    for (const cell of row) {
      if (cell.type === "data")
        dataModules++;
    }
  }
  return {
    matrix,
    cells,
    version,
    errorCorrection,
    moduleCount
  };
}

// node_modules/vesk-qr/dist/encoding/payload.js
function buildURLPayload(url) {
  return { type: "url", data: url };
}
function buildVCardPayload(fields) {
  const lines = ["BEGIN:VCARD", "VERSION:3.0"];
  if (fields.name)
    lines.push(`FN:${fields.name}`);
  if (fields.org)
    lines.push(`ORG:${fields.org}`);
  if (fields.email)
    lines.push(`EMAIL:${fields.email}`);
  if (fields.phone)
    lines.push(`TEL:${fields.phone}`);
  if (fields.url)
    lines.push(`URL:${fields.url}`);
  if (fields.address)
    lines.push(`ADR:${fields.address}`);
  lines.push("END:VCARD");
  return { type: "vcard", data: lines.join("\n") };
}
function buildWiFiPayload(fields) {
  const auth = fields.auth ?? "WPA";
  const hidden = fields.hidden ? ";H:true;" : ";";
  return {
    type: "wifi",
    data: `WIFI:T:${auth};S:${fields.ssid};P:${fields.password}${hidden}`
  };
}
function buildTextPayload(text) {
  return { type: "text", data: text };
}

// node_modules/vesk-qr/dist/generative/seeded-rng.js
function createSeededRNG(seed) {
  let s0 = seed >>> 0;
  let s1 = seed * 2654435769 + 3210233709 >>> 0;
  if (s0 === 0)
    s0 = 2654435769;
  if (s1 === 0)
    s1 = 3210233709;
  const state = { s0, s1 };
  const next = () => {
    let { s0: x, s1: y } = state;
    x ^= x << 23;
    x ^= x >>> 17;
    x ^= y ^ y >>> 26;
    state.s0 = y;
    state.s1 = x;
    return (x + y >>> 0) / 4294967296;
  };
  const nextInt = (min, max) => {
    const range = max - min + 1;
    if (range <= 0)
      return min;
    return min + Math.floor(next() * range);
  };
  return { next, nextInt, seed };
}
function hashStringToSeed(str) {
  let hash = 2166136261 >>> 0;
  const bytes = new TextEncoder().encode(str);
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    if (byte === void 0)
      continue;
    hash ^= byte;
    hash = hash * 16777619 >>> 0;
  }
  return hash;
}
function combineSeeds(a, b) {
  return (a * 2654435769 ^ b) >>> 0;
}

// node_modules/vesk-qr/dist/generative/treatment-plan.js
function estimateDensity(dataModules, totalModules) {
  const ratio = totalModules > 0 ? dataModules / totalModules : 0;
  if (ratio < 0.35)
    return "low";
  if (ratio < 0.6)
    return "medium";
  return "high";
}
function buildTreatmentPlan(data, config2, dataModules, totalModules) {
  const style = config2.style;
  const options = config2.options;
  const payloadHash = hashStringToSeed(data);
  const userSeed = options.seed ?? hashStringToSeed(config2.colors.foreground + config2.colors.background);
  const seed = combineSeeds(payloadHash, userSeed);
  const rng = createSeededRNG(seed);
  const density = estimateDensity(dataModules, totalModules);
  let connectorFrequency = style.connectorFrequency ?? 1;
  let microDetailFrequency = style.microDetailFrequency ?? 1;
  let finderLayers = style.finderLayers ?? 3;
  if (density === "high") {
    connectorFrequency = Math.min(connectorFrequency, 1);
    microDetailFrequency = Math.min(microDetailFrequency, 1);
    finderLayers = Math.min(finderLayers, 3);
  } else if (density === "medium") {
    connectorFrequency = Math.min(connectorFrequency, 2);
    microDetailFrequency = Math.min(microDetailFrequency, 2);
  }
  const moduleShapes = /* @__PURE__ */ new Map();
  const baseShape = style.module ?? "rounded-square";
  const connectors = [];
  if (style.connectors && connectorFrequency > 0) {
    const connectorCount = connectorFrequency * 8;
    const matrixDim = Math.sqrt(totalModules) | 0;
    const margin = 4;
    const playArea = matrixDim - margin * 2;
    for (let i = 0; i < connectorCount; i++) {
      const x1 = margin + Math.floor(rng.next() * playArea);
      const y1 = margin + Math.floor(rng.next() * playArea);
      const angle = rng.next() * Math.PI;
      const length = 1 + Math.floor(rng.next() * 3);
      const x2 = x1 + Math.floor(Math.cos(angle) * length);
      const y2 = y1 + Math.floor(Math.sin(angle) * length);
      connectors.push({
        x1,
        y1,
        x2: Math.max(margin, Math.min(matrixDim - margin - 1, x2)),
        y2: Math.max(margin, Math.min(matrixDim - margin - 1, y2)),
        thickness: 0.35 + rng.next() * 0.15,
        // 0.35–0.5 module width
        opacity: 0.5 + rng.next() * 0.3
        // 0.5–0.8
      });
    }
  }
  const microDetails = [];
  if (style.microDetails && microDetailFrequency > 0) {
    const detailCount = microDetailFrequency * 12;
    const matrixDim = Math.sqrt(totalModules) | 0;
    const margin = 4;
    for (let i = 0; i < detailCount; i++) {
      const x = margin + Math.floor(rng.next() * (matrixDim - margin * 2));
      const y = margin + Math.floor(rng.next() * (matrixDim - margin * 2));
      const types = ["dot", "micro-square", "line", "corner"];
      const type = types[Math.floor(rng.next() * types.length)];
      microDetails.push({
        type,
        x,
        y,
        size: 0.3 + rng.next() * 0.4,
        // 0.3–0.7 module
        rotation: rng.next() * Math.PI * 2
      });
    }
  }
  return {
    seed,
    moduleShapes,
    connectors,
    microDetails,
    finderLayers,
    density
  };
}
function getModuleShapeForCell(plan, row, col, baseShape) {
  const key = `${row},${col}`;
  const cached = plan.moduleShapes.get(key);
  if (cached)
    return cached;
  const seed = combineSeeds(plan.seed, hashStringToSeed(key));
  const rng = createSeededRNG(seed);
  const shapes = baseShape === "combination" ? ["square", "small-square", "rounded-square", "circle", "rectangle"] : [baseShape];
  if (baseShape !== "combination") {
    plan.moduleShapes.set(key, baseShape);
    return baseShape;
  }
  const chosen = shapes[Math.floor(rng.next() * shapes.length)];
  plan.moduleShapes.set(key, chosen);
  return chosen;
}

// node_modules/vesk-qr/dist/geometry/modules.js
function moduleStyle(foreground, opacity = 1) {
  return { fill: foreground, opacity };
}
function renderSquareModule(x, y, foreground, size = 1) {
  return [
    {
      kind: "rect",
      x,
      y,
      w: size,
      h: size,
      ...moduleStyle(foreground)
    }
  ];
}
function renderSmallSquareModule(x, y, foreground) {
  const pad = 0.15;
  return [
    {
      kind: "rect",
      x: x + pad,
      y: y + pad,
      w: 1 - pad * 2,
      h: 1 - pad * 2,
      ...moduleStyle(foreground)
    }
  ];
}
function renderRoundedSquareModule(x, y, foreground) {
  const pad = 0.05;
  const r = 0.2;
  const inner = 1 - pad * 2;
  return [
    {
      kind: "rect",
      x: x + pad,
      y: y + pad,
      w: inner,
      h: inner,
      r,
      ...moduleStyle(foreground)
    }
  ];
}
function renderMicroSquareModule(x, y, foreground) {
  const pad = 0.3;
  return [
    {
      kind: "rect",
      x: x + pad,
      y: y + pad,
      w: 1 - pad * 2,
      h: 1 - pad * 2,
      ...moduleStyle(foreground)
    }
  ];
}
function renderCircleModule(x, y, foreground) {
  const cx = x + 0.5;
  const cy = y + 0.5;
  const r = 0.45;
  return [
    {
      kind: "circle",
      x: cx,
      y: cy,
      r,
      ...moduleStyle(foreground)
    }
  ];
}
function renderRectangleModule(x, y, foreground, horizontal = true) {
  const pad = 0.2;
  if (horizontal) {
    return [
      {
        kind: "rect",
        x: x + pad,
        y: y + 0.35,
        w: 1 - pad * 2,
        h: 0.3,
        ...moduleStyle(foreground)
      }
    ];
  }
  return [
    {
      kind: "rect",
      x: x + 0.35,
      y: y + pad,
      w: 0.3,
      h: 1 - pad * 2,
      ...moduleStyle(foreground)
    }
  ];
}
function renderModuleShape(shape, x, y, foreground) {
  switch (shape) {
    case "square":
      return renderSquareModule(x, y, foreground);
    case "small-square":
      return renderSmallSquareModule(x, y, foreground);
    case "rounded-square":
      return renderRoundedSquareModule(x, y, foreground);
    case "micro-square":
      return renderMicroSquareModule(x, y, foreground);
    case "circle":
      return renderCircleModule(x, y, foreground);
    case "rectangle":
      return renderRectangleModule(x, y, foreground, (x + y) % 2 === 0);
    case "combination":
      return renderRoundedSquareModule(x, y, foreground);
    default:
      return renderSquareModule(x, y, foreground);
  }
}

// node_modules/vesk-qr/dist/geometry/finder.js
function finderStyle(foreground, opacity = 1) {
  return { fill: foreground, opacity };
}
function renderNestedSquareFinder(originX, originY, foreground, layers = 3) {
  const ops = [];
  const finderSize = 7;
  const clampedLayers = Math.min(Math.max(layers, 2), 5);
  const centerX = originX + finderSize / 2;
  const centerY = originY + finderSize / 2;
  for (let layer = 0; layer < clampedLayers; layer++) {
    const inset = layer * 2;
    const layerSize = finderSize - inset * 2;
    if (layerSize <= 0)
      break;
    const layerX = originX + inset;
    const layerY = originY + inset;
    if (layerSize === 1) {
      ops.push({
        kind: "rect",
        x: layerX,
        y: layerY,
        w: 1,
        h: 1,
        ...finderStyle(foreground)
      });
    } else if (layerSize === 3) {
      ops.push({
        kind: "rect",
        x: layerX,
        y: layerY,
        w: 3,
        h: 3,
        ...finderStyle(foreground)
      });
    } else {
      const ringThickness = 1;
      ops.push({
        kind: "rect",
        x: layerX,
        y: layerY,
        w: layerSize,
        h: ringThickness,
        ...finderStyle(foreground)
      });
      ops.push({
        kind: "rect",
        x: layerX,
        y: layerY + layerSize - ringThickness,
        w: layerSize,
        h: ringThickness,
        ...finderStyle(foreground)
      });
      ops.push({
        kind: "rect",
        x: layerX,
        y: layerY + ringThickness,
        w: ringThickness,
        h: layerSize - ringThickness * 2,
        ...finderStyle(foreground)
      });
      ops.push({
        kind: "rect",
        x: layerX + layerSize - ringThickness,
        y: layerY + ringThickness,
        w: ringThickness,
        h: layerSize - ringThickness * 2,
        ...finderStyle(foreground)
      });
    }
  }
  return ops;
}
function renderStandardFinder(originX, originY, foreground) {
  const ops = [];
  const size = 7;
  ops.push({
    kind: "rect",
    x: originX,
    y: originY,
    w: size,
    h: size,
    ...finderStyle(foreground)
  });
  ops.push({
    kind: "rect",
    x: originX + 2,
    y: originY + 2,
    w: 3,
    h: 3,
    ...finderStyle(foreground)
  });
  return ops;
}
function renderAllFinders(originX, originY, matrixSize, foreground, style, layers) {
  const ops = [];
  const finderSize = 7;
  if (style === "nested-square") {
    ops.push(...renderNestedSquareFinder(originX, originY, foreground, layers));
  } else {
    ops.push(...renderStandardFinder(originX, originY, foreground));
  }
  const topRightX = originX + matrixSize - finderSize;
  if (style === "nested-square") {
    ops.push(...renderNestedSquareFinder(topRightX, originY, foreground, layers));
  } else {
    ops.push(...renderStandardFinder(topRightX, originY, foreground));
  }
  const bottomLeftY = originY + matrixSize - finderSize;
  if (style === "nested-square") {
    ops.push(...renderNestedSquareFinder(originX, bottomLeftY, foreground, layers));
  } else {
    ops.push(...renderStandardFinder(originX, bottomLeftY, foreground));
  }
  return ops;
}

// node_modules/vesk-qr/dist/geometry/alignment.js
function renderAlignmentPattern(originX, originY, foreground, nested = true) {
  const ops = [];
  const size = 5;
  ops.push({
    kind: "rect",
    x: originX,
    y: originY,
    w: size,
    h: size,
    fill: foreground
  });
  ops.push({
    kind: "rect",
    x: originX + 2,
    y: originY + 2,
    w: 1,
    h: 1,
    fill: foreground
  });
  if (nested) {
    ops.push({
      kind: "rect",
      x: originX + 2,
      y: originY + 2,
      w: 1,
      h: 1,
      fill: foreground,
      opacity: 1
    });
  }
  return ops;
}
function getAlignmentCoordinates(version) {
  if (version < 2)
    return [];
  const table = {
    2: [6],
    3: [6, 12],
    4: [6, 14],
    5: [6, 16],
    6: [6, 18],
    7: [6, 20],
    8: [6, 22],
    9: [6, 24],
    10: [6, 26],
    11: [6, 28],
    12: [6, 30]
  };
  const positions = table[version];
  if (!positions) {
    const step = Math.floor((version * 4 + 17) / (version + 1));
    const positions2 = [6];
    let pos = 6;
    while (pos + step < version * 4 + 17 - 6) {
      pos += step;
      positions2.push(pos);
    }
    return positions2.flatMap((r) => positions2.map((c) => [r, c]));
  }
  const result = [];
  for (const r of positions) {
    for (const c of positions) {
      if (positions.length === 1) {
        result.push([r, c]);
      } else if (!(r === positions[0] && c === positions[0])) {
        result.push([r, c]);
      }
    }
  }
  return result;
}

// node_modules/vesk-qr/dist/geometry/connectors.js
function renderConnectors(connectors, foreground, opacityMultiplier = 1) {
  const ops = [];
  for (const conn of connectors) {
    const opacity = Math.min(1, conn.opacity * opacityMultiplier);
    ops.push({
      kind: "line",
      x: conn.x1 + 0.5,
      y: conn.y1 + 0.5,
      x2: conn.x2 + 0.5,
      y2: conn.y2 + 0.5,
      stroke: foreground,
      strokeWidth: conn.thickness,
      opacity
    });
  }
  return ops;
}
function filterSafeConnectors(connectors, cells) {
  const safe = [];
  const QUIET_ZONE = 4;
  for (const conn of connectors) {
    const steps = Math.max(Math.abs(conn.x2 - conn.x1), Math.abs(conn.y2 - conn.y1)) * 2;
    let overlaps = false;
    for (let s = 0; s <= steps; s++) {
      const t = s / Math.max(steps, 1);
      const x = conn.x1 + (conn.x2 - conn.x1) * t;
      const y = conn.y1 + (conn.y2 - conn.y1) * t;
      if (x < QUIET_ZONE || y < QUIET_ZONE || x >= cells.length - QUIET_ZONE || y >= (cells[0]?.length ?? 0) - QUIET_ZONE) {
        overlaps = true;
        break;
      }
      const row = cells[Math.round(y)];
      const cell = row?.[Math.round(x)];
      if (cell && (cell.isFunctional || cell.type === "data" && cell.isDark)) {
        overlaps = true;
        break;
      }
    }
    if (!overlaps) {
      safe.push(conn);
    }
  }
  return safe;
}

// node_modules/vesk-qr/dist/geometry/micro-details.js
function detailStyle(foreground, opacity = 0.8) {
  return { fill: foreground, opacity };
}
function renderMicroDetail(detail, foreground) {
  const { type, x, y, size, rotation } = detail;
  const ops = [];
  switch (type) {
    case "dot": {
      const r = size * 0.5;
      ops.push({
        kind: "circle",
        x: x + 0.5,
        y: y + 0.5,
        r,
        ...detailStyle(foreground)
      });
      break;
    }
    case "micro-square": {
      const pad = (1 - size) / 2;
      ops.push({
        kind: "rect",
        x: x + pad,
        y: y + pad,
        w: size,
        h: size,
        ...detailStyle(foreground)
      });
      break;
    }
    case "line": {
      const len = size;
      const dx = Math.cos(rotation) * len;
      const dy = Math.sin(rotation) * len;
      ops.push({
        kind: "line",
        x: x + 0.5 - dx / 2,
        y: y + 0.5 - dy / 2,
        x2: x + 0.5 + dx / 2,
        y2: y + 0.5 + dy / 2,
        stroke: foreground,
        strokeWidth: size * 0.2,
        opacity: 0.8
      });
      break;
    }
    case "corner": {
      const arm = size * 0.6;
      const strokeW = size * 0.15;
      ops.push({
        kind: "line",
        x: x + 0.5 - arm / 2,
        y: y + 0.5,
        x2: x + 0.5 + arm / 2,
        y2: y + 0.5,
        stroke: foreground,
        strokeWidth: strokeW,
        opacity: 0.8
      }, {
        kind: "line",
        x: x + 0.5,
        y: y + 0.5 - arm / 2,
        x2: x + 0.5,
        y2: y + 0.5 + arm / 2,
        stroke: foreground,
        strokeWidth: strokeW,
        opacity: 0.8
      });
      break;
    }
  }
  return ops;
}
function filterSafeMicroDetails(details, cells) {
  const safe = [];
  const QUIET_ZONE = 4;
  for (const detail of details) {
    const { x, y } = detail;
    if (x < QUIET_ZONE || y < QUIET_ZONE || x >= cells.length - QUIET_ZONE || y >= (cells[0]?.length ?? 0) - QUIET_ZONE) {
      continue;
    }
    const row = cells[Math.round(y)];
    const cell = row?.[Math.round(x)];
    if (!cell || !cell.isDark || cell.type !== "data") {
      continue;
    }
    safe.push(detail);
  }
  return safe;
}

// node_modules/vesk-qr/dist/geometry/generator.js
function generateGeometry(cells, plan, config2, matrixSize) {
  const ops = [];
  const style = config2.style;
  const foreground = style.monochrome ? "#000000" : config2.colors.foreground;
  const QUIET_ZONE = 4;
  const finderOps = renderAllFinders(
    QUIET_ZONE,
    // origin within the full grid (quiet zone offset)
    QUIET_ZONE,
    matrixSize,
    foreground,
    style.finder,
    style.finderLayers
  );
  ops.push(...finderOps);
  const alignmentCoords = getAlignmentCoordinates(config2.options.version);
  for (const [ar, ac] of alignmentCoords) {
    ops.push(...renderAlignmentPattern(QUIET_ZONE + ac, QUIET_ZONE + ar, foreground, true));
  }
  const baseShape = style.module === "combination" ? "combination" : style.module ?? "rounded-square";
  for (let r = 0; r < cells.length; r++) {
    const row = cells[r];
    if (!row)
      continue;
    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (!cell)
        continue;
      if (cell.type === "quiet")
        continue;
      if (cell.isFunctional)
        continue;
      if (!cell.isDark)
        continue;
      const shape = getModuleShapeForCell(plan, r, c, baseShape);
      ops.push(...renderModuleShape(shape, c, r, foreground));
    }
  }
  if (style.connectors) {
    const safeConnectors = filterSafeConnectors(plan.connectors, cells);
    ops.push(...renderConnectors(safeConnectors, foreground, style.monochrome ? 0.7 : 1));
  }
  if (style.microDetails) {
    const safeDetails = filterSafeMicroDetails(plan.microDetails, cells);
    for (const detail of safeDetails) {
      ops.push(...renderMicroDetail(detail, foreground));
    }
  }
  return ops;
}

// node_modules/vesk-qr/dist/rendering/svg.js
function escapeAttr(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function fmt(n) {
  return Math.round(n * 1e3) / 1e3;
}
function shapeOpToSVG(op, moduleSizePx) {
  const scale = moduleSizePx;
  const attrs = [];
  switch (op.kind) {
    case "rect": {
      const x = fmt(op.x * scale);
      const y = fmt(op.y * scale);
      const w = fmt((op.w ?? 1) * scale);
      const h = fmt((op.h ?? 1) * scale);
      attrs.push(`x="${x}"`);
      attrs.push(`y="${y}"`);
      attrs.push(`width="${w}"`);
      attrs.push(`height="${h}"`);
      if (op.r !== void 0) {
        const rx = fmt(op.r * scale);
        attrs.push(`rx="${rx}"`);
        attrs.push(`ry="${rx}"`);
      }
      attrs.push(`fill="${escapeAttr(op.fill ?? "#000000")}"`);
      if (op.opacity !== void 0 && op.opacity < 1) {
        attrs.push(`opacity="${fmt(op.opacity)}"`);
      }
      return `<rect ${attrs.join(" ")} />`;
    }
    case "circle": {
      const cx = fmt(op.x * scale);
      const cy = fmt(op.y * scale);
      const r = fmt((op.r ?? 0.5) * scale);
      attrs.push(`cx="${cx}"`);
      attrs.push(`cy="${cy}"`);
      attrs.push(`r="${r}"`);
      attrs.push(`fill="${escapeAttr(op.fill ?? "#000000")}"`);
      if (op.opacity !== void 0 && op.opacity < 1) {
        attrs.push(`opacity="${fmt(op.opacity)}"`);
      }
      return `<circle ${attrs.join(" ")} />`;
    }
    case "line": {
      const x1 = fmt(op.x * scale);
      const y1 = fmt(op.y * scale);
      const x2 = fmt((op.x2 ?? op.x) * scale);
      const y2 = fmt((op.y2 ?? op.y) * scale);
      attrs.push(`x1="${x1}"`);
      attrs.push(`y1="${y1}"`);
      attrs.push(`x2="${x2}"`);
      attrs.push(`y2="${y2}"`);
      attrs.push(`stroke="${escapeAttr(op.stroke ?? "#000000")}"`);
      if (op.strokeWidth !== void 0) {
        attrs.push(`stroke-width="${fmt(op.strokeWidth * scale)}"`);
      }
      attrs.push(`stroke-linecap="round"`);
      attrs.push(`fill="none"`);
      if (op.opacity !== void 0 && op.opacity < 1) {
        attrs.push(`opacity="${fmt(op.opacity)}"`);
      }
      return `<line ${attrs.join(" ")} />`;
    }
    case "path": {
      attrs.push(`d="${escapeAttr(op.d ?? "")}"`);
      attrs.push(`fill="${escapeAttr(op.fill ?? "#000000")}"`);
      if (op.stroke !== void 0) {
        attrs.push(`stroke="${escapeAttr(op.stroke)}"`);
      }
      if (op.strokeWidth !== void 0) {
        attrs.push(`stroke-width="${fmt(op.strokeWidth * scale)}"`);
      }
      if (op.opacity !== void 0 && op.opacity < 1) {
        attrs.push(`opacity="${fmt(op.opacity)}"`);
      }
      return `<path ${attrs.join(" ")} />`;
    }
    default:
      return "";
  }
}
function renderSVG(ops, totalModules, moduleSizePx, colors, transparentBackground = false) {
  const sizePx = totalModules * moduleSizePx;
  const foreground = colors.foreground ?? "#111111";
  const background = colors.background ?? "#FFFFFF";
  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg"`);
  parts.push(` width="${sizePx}"`);
  parts.push(` height="${sizePx}"`);
  parts.push(` viewBox="0 0 ${sizePx} ${sizePx}"`);
  parts.push(` shape-rendering="crispEdges"`);
  parts.push(">");
  if (!transparentBackground) {
    parts.push(`<rect width="${sizePx}" height="${sizePx}" fill="${escapeAttr(background)}" />`);
  }
  for (const op of ops) {
    parts.push(shapeOpToSVG(op, moduleSizePx));
  }
  parts.push("</svg>");
  return parts.join("\n");
}
function renderQRCodeToSVG(ops, metadata, colors, transparentBackground = false) {
  const totalModules = metadata.moduleCount;
  const moduleSizePx = metadata.size / totalModules;
  return renderSVG(ops, totalModules, moduleSizePx, colors, transparentBackground);
}

// node_modules/vesk-qr/dist/rendering/raster.js
function isCanvasAvailable() {
  if (typeof OffscreenCanvas !== "undefined")
    return true;
  if (typeof document !== "undefined" && typeof HTMLCanvasElement !== "undefined")
    return true;
  return typeof process !== "undefined" && !!process.versions?.node;
}
async function createCanvas(width, height) {
  if (typeof OffscreenCanvas !== "undefined") {
    return new OffscreenCanvas(width, height);
  }
  if (typeof document !== "undefined" && typeof HTMLCanvasElement !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  try {
    const { createCanvas: createNodeCanvas } = await import("canvas");
    return createNodeCanvas(width, height);
  } catch {
    throw new CanvasUnavailableError("Canvas is not available in this environment. Install the `canvas` package for Node raster export, or use SVG/PDF output instead.");
  }
}
async function getCanvasContext(width, height) {
  if (!isCanvasAvailable() && typeof process === "undefined") {
    throw new CanvasUnavailableError();
  }
  const canvas = await createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  if (!ctx || !(ctx instanceof CanvasRenderingContext2D) && !(ctx instanceof OffscreenCanvasRenderingContext2D)) {
    throw new CanvasUnavailableError("Could not obtain a 2D rendering context.");
  }
  return ctx;
}
async function renderPNG(ops, totalModules, moduleSizePx, colors, transparentBackground = false) {
  const sizePx = Math.ceil(totalModules * moduleSizePx);
  const foreground = colors.foreground ?? "#111111";
  const background = colors.background ?? "#FFFFFF";
  const ctx = await getCanvasContext(sizePx, sizePx);
  if (!transparentBackground) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, sizePx, sizePx);
  }
  for (const op of ops) {
    drawShapeOp(ctx, op, moduleSizePx, foreground);
  }
  const canvas = ctx.canvas;
  if (typeof canvas.toBuffer === "function") {
    const buffer = canvas.toBuffer();
    return new Uint8Array(buffer);
  }
  if (typeof canvas.toDataURL === "function" && typeof window !== "undefined") {
    const dataURL = canvas.toDataURL("image/png");
    return dataURLToUint8Array(dataURL);
  }
  throw new CanvasUnavailableError("No PNG encoding method available on this canvas.");
}
async function renderWebP(ops, totalModules, moduleSizePx, colors, transparentBackground = false) {
  const sizePx = Math.ceil(totalModules * moduleSizePx);
  const foreground = colors.foreground ?? "#111111";
  const background = colors.background ?? "#FFFFFF";
  const ctx = await getCanvasContext(sizePx, sizePx);
  if (!transparentBackground) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, sizePx, sizePx);
  }
  for (const op of ops) {
    drawShapeOp(ctx, op, moduleSizePx, foreground);
  }
  const canvas = ctx.canvas;
  if (typeof canvas.toBuffer === "function") {
    try {
      const buffer = canvas.toBuffer("image/webp");
      return new Uint8Array(buffer);
    } catch {
    }
  }
  if (typeof canvas.toDataURL === "function" && typeof window !== "undefined") {
    try {
      const dataURL = canvas.toDataURL("image/webp");
      return dataURLToUint8Array(dataURL);
    } catch {
    }
  }
  return renderPNG(ops, totalModules, moduleSizePx, colors, transparentBackground);
}
function drawShapeOp(ctx, op, moduleSizePx, defaultForeground) {
  const scale = moduleSizePx;
  ctx.save();
  if (op.opacity !== void 0 && op.opacity < 1) {
    ctx.globalAlpha = op.opacity;
  }
  switch (op.kind) {
    case "rect": {
      const x = op.x * scale;
      const y = op.y * scale;
      const w = (op.w ?? 1) * scale;
      const h = (op.h ?? 1) * scale;
      ctx.fillStyle = op.fill ?? defaultForeground;
      if (op.r !== void 0 && op.r > 0) {
        const r = op.r * scale;
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(x, y, w, h);
      }
      break;
    }
    case "circle": {
      const cx = op.x * scale;
      const cy = op.y * scale;
      const r = (op.r ?? 0.5) * scale;
      ctx.fillStyle = op.fill ?? defaultForeground;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "line": {
      const x1 = op.x * scale;
      const y1 = op.y * scale;
      const x2 = (op.x2 ?? op.x) * scale;
      const y2 = (op.y2 ?? op.y) * scale;
      ctx.strokeStyle = op.stroke ?? defaultForeground;
      ctx.lineWidth = (op.strokeWidth ?? 1) * scale;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      break;
    }
    case "path": {
      break;
    }
  }
  ctx.restore();
}
function dataURLToUint8Array(dataURL) {
  const parts = dataURL.split(",");
  const base64 = parts[1];
  if (!base64) {
    throw new CanvasUnavailableError("Invalid data URL for PNG conversion.");
  }
  const bytes = atob(base64);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    arr[i] = bytes.charCodeAt(i);
  }
  return arr;
}

// node_modules/vesk-qr/dist/rendering/pdf.js
function renderPDF(svg, sizePx, colors) {
  const svgBytes = new TextEncoder().encode(svg);
  const svgBase64 = btoa(String.fromCharCode(...svgBytes));
  const pageWidth = sizePx;
  const pageHeight = sizePx;
  const objects = [];
  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj");
  objects.push("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj");
  const pageContent = `BT /F1 12 Tf 50 700 Td (Cofoundr QR Code \u2014 see embedded SVG) Tj ET`;
  objects.push(`3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents 6 0 R /Resources << /Font << /F1 4 0 R >> >> >>
endobj`);
  objects.push("4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj");
  const svgStream = `<< /Type /EmbeddedFile /Subtype /image/svg+xml /Length ${svgBase64.length} >>
stream
${svgBase64}
endstream`;
  objects.push(`5 0 obj
${svgStream}
endobj`);
  objects.push(`6 0 obj
<< /Length ${pageContent.length} >>
stream
${pageContent}
endstream`);
  const offsets = [];
  let xref = "xref\n0 " + (objects.length + 1) + "\n";
  xref += "0000000000 65535 f \n";
  let offset = 0;
  const objectPositions = [];
  for (let i = 0; i < objects.length; i++) {
    objectPositions.push(offset);
    const objNum = i + 1;
    const prefix = `${objNum} 0 obj
`;
    const suffix = "\nendobj\n";
    const objContent = objects[i];
    if (!objContent)
      continue;
    offset += prefix.length + objContent.length + suffix.length;
  }
  for (const pos of objectPositions) {
    xref += `${pos.toString().padStart(10, "0")} 00000 n 
`;
  }
  const trailer = `trailer
<< /Size ${objects.length + 1} /Root 1 0 R >>
startxref
${offset}
%%EOF`;
  const pdfContent = `%PDF-1.4
` + objects.join("\n") + "\n" + xref + "\n" + trailer;
  const pdfBytes = new TextEncoder().encode(pdfContent);
  return pdfBytes;
}

// node_modules/vesk-qr/dist/validation/scan-validator.js
async function loadDecoder() {
  if (typeof document !== "undefined") {
    try {
      const mod = await import("@zxing/browser");
      const reader = new mod.BrowserQRCodeReader();
      return {
        decode: async (data) => {
          const result = await reader.decodeFromDataURL(typeof data === "string" ? data : "");
          return result.getText();
        }
      };
    } catch {
    }
  }
  if (typeof process !== "undefined" && !!process.versions?.node) {
    try {
      const mod = await import("@zxing/node");
      const zxing = new mod.ZXing();
      return {
        decode: async (data) => {
          const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
          return zxing.decodeImage(bytes);
        }
      };
    } catch {
    }
  }
  return null;
}
async function validateScan(svgOrImage, expectedPayload) {
  const decoder = await loadDecoder();
  if (!decoder) {
    return {
      valid: false,
      decoded: null,
      error: "No independent QR decoder available. Install @zxing/browser (browser) or @zxing/node (Node) to enable scan validation."
    };
  }
  try {
    const decoded = await decoder.decode(svgOrImage);
    if (decoded === expectedPayload) {
      return { valid: true, decoded, error: null };
    }
    return {
      valid: decoded.includes(expectedPayload) || expectedPayload.includes(decoded),
      decoded,
      error: decoded !== expectedPayload ? `Decoded payload "${decoded}" does not match expected "${expectedPayload}".` : null
    };
  } catch (err) {
    return {
      valid: false,
      decoded: null,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
async function assertScanReliability(svg, expectedPayload) {
  const result = await validateScan(svg, expectedPayload);
  if (!result.valid && !result.error?.includes("No independent QR decoder available")) {
    throw new ScanReliabilityError(result.error ?? "QR code failed independent decode verification.", result.decoded);
  }
}

// node_modules/vesk-qr/dist/presets/index.js
var architectural = {
  name: "architectural",
  module: "rounded-square",
  finder: "nested-square",
  connectors: true,
  microDetails: true,
  connectorFrequency: 1,
  microDetailFrequency: 1,
  finderLayers: 3,
  monochrome: false
};
var architecturalMinimal = {
  name: "architectural-minimal",
  module: "square",
  finder: "nested-square",
  connectors: false,
  microDetails: false,
  connectorFrequency: 0,
  microDetailFrequency: 0,
  finderLayers: 2,
  monochrome: false
};
var architecturalTechnical = {
  name: "architectural-technical",
  module: "rectangle",
  finder: "nested-square",
  connectors: true,
  microDetails: true,
  connectorFrequency: 3,
  microDetailFrequency: 1,
  finderLayers: 3,
  monochrome: false
};
var architecturalMicro = {
  name: "architectural-micro",
  module: "micro-square",
  finder: "nested-square",
  connectors: false,
  microDetails: true,
  connectorFrequency: 0,
  microDetailFrequency: 3,
  finderLayers: 4,
  monochrome: false
};
var architecturalStructural = {
  name: "architectural-structural",
  module: "square",
  finder: "nested-square",
  connectors: false,
  microDetails: false,
  connectorFrequency: 0,
  microDetailFrequency: 0,
  finderLayers: 5,
  monochrome: false
};
var architecturalMonochrome = {
  name: "architectural-monochrome",
  module: "square",
  finder: "nested-square",
  connectors: false,
  microDetails: false,
  connectorFrequency: 0,
  microDetailFrequency: 0,
  finderLayers: 3,
  monochrome: true
};
var presets = {
  architectural,
  "architectural-minimal": architecturalMinimal,
  "architectural-technical": architecturalTechnical,
  "architectural-micro": architecturalMicro,
  "architectural-structural": architecturalStructural,
  "architectural-monochrome": architecturalMonochrome
  // "custom" is not a preset config; it's handled specially in resolution.
};
function getPreset(name) {
  return presets[name];
}

// node_modules/vesk-qr/dist/cofoundr-matrix.js
var DEFAULTS = {
  errorCorrection: "H",
  margin: 4,
  size: 1200,
  foreground: "#111111",
  background: "#FFFFFF"
};
function resolveConfig(options) {
  const style = options.style ?? {};
  const colors = options.colors ?? {};
  const opts = options.options ?? {};
  let presetConfig;
  let effectiveStyle = { ...style };
  if (style.preset && style.preset !== "custom") {
    presetConfig = getPreset(style.preset);
    if (presetConfig) {
      effectiveStyle = {
        ...presetConfig,
        ...style,
        // Preserve the preset name for metadata.
        preset: style.preset
      };
    }
  }
  const resolved = {
    data: options.data,
    style: {
      preset: effectiveStyle.preset ?? "custom",
      module: effectiveStyle.module ?? "rounded-square",
      finder: effectiveStyle.finder ?? "nested-square",
      connectors: effectiveStyle.connectors ?? true,
      microDetails: effectiveStyle.microDetails ?? true,
      connectorFrequency: effectiveStyle.connectorFrequency ?? 1,
      microDetailFrequency: effectiveStyle.microDetailFrequency ?? 1,
      finderLayers: effectiveStyle.finderLayers ?? 3,
      monochrome: effectiveStyle.monochrome ?? false
    },
    colors: {
      foreground: colors.foreground ?? DEFAULTS.foreground,
      background: colors.background ?? DEFAULTS.background
    },
    options: {
      errorCorrection: opts.errorCorrection ?? DEFAULTS.errorCorrection,
      margin: opts.margin ?? DEFAULTS.margin,
      size: opts.size ?? DEFAULTS.size,
      seed: opts.seed ?? 0,
      version: opts.version ?? 0,
      transparentBackground: opts.transparentBackground ?? false,
      skipValidation: opts.skipValidation ?? false
    }
  };
  if (resolved.options.margin < 4) {
    throw new InvalidConfigError(`Margin (quiet zone) must be at least 4 modules per QR spec. Got ${resolved.options.margin}.`);
  }
  if (resolved.options.size < 100 || resolved.options.size > 5e3) {
    throw new InvalidConfigError(`Size must be between 100 and 5000 pixels. Got ${resolved.options.size}.`);
  }
  if (resolved.style.finderLayers !== void 0 && (resolved.style.finderLayers < 2 || resolved.style.finderLayers > 5)) {
    throw new InvalidConfigError(`finderLayers must be between 2 and 5. Got ${resolved.style.finderLayers}.`);
  }
  return resolved;
}
function generateSeed() {
  return Math.floor(Math.random() * 2147483647) + 1 >>> 0;
}
var QRResultImpl = class {
  svg;
  ops;
  metadata;
  expectedPayload;
  matrix;
  totalModules;
  moduleSizePx;
  colors;
  transparentBackground;
  constructor(params) {
    this.svg = params.svg;
    this.ops = params.ops;
    this.metadata = params.metadata;
    this.expectedPayload = params.expectedPayload;
    this.matrix = params.matrix;
    this.totalModules = params.totalModules;
    this.moduleSizePx = params.moduleSizePx;
    this.colors = params.colors;
    this.transparentBackground = params.transparentBackground;
  }
  toSVG() {
    return this.svg;
  }
  async toPNG() {
    return renderPNG(this.ops, this.totalModules, this.moduleSizePx, { foreground: this.colors.foreground, background: this.colors.background }, this.transparentBackground);
  }
  async toWebP() {
    return renderWebP(this.ops, this.totalModules, this.moduleSizePx, { foreground: this.colors.foreground, background: this.colors.background }, this.transparentBackground);
  }
  async toPDF() {
    return renderPDF(this.svg, this.metadata.size, {
      foreground: this.colors.foreground,
      background: this.colors.background
    });
  }
  getMatrix() {
    return this.matrix.map((row) => [...row]);
  }
  getMetadata() {
    return this.metadata;
  }
  getSeed() {
    return this.metadata.seed;
  }
  getPreset() {
    return this.metadata.preset;
  }
};
async function generate(options) {
  const config2 = resolveConfig(options);
  const seed = config2.options.seed ?? generateSeed();
  let encoded;
  try {
    encoded = await encodePayload({
      data: config2.data,
      errorCorrection: config2.options.errorCorrection,
      version: config2.options.version
    });
  } catch (err) {
    if (err instanceof QREncodingError)
      throw err;
    throw new QREncodingError(err instanceof Error ? err.message : String(err));
  }
  const { matrix: rawMatrix, cells, version, errorCorrection } = encoded;
  const QUIET_ZONE = config2.options.margin;
  const matrixSize = encoded.moduleCount;
  const totalModules = matrixSize + QUIET_ZONE * 2;
  let dataModules = 0;
  for (const row of cells) {
    for (const cell of row) {
      if (cell.type === "data")
        dataModules++;
    }
  }
  const resolvedConfigWithSeed = {
    ...config2,
    options: { ...config2.options, seed }
  };
  const plan = buildTreatmentPlan(config2.data, resolvedConfigWithSeed, dataModules, matrixSize * matrixSize);
  const ops = generateGeometry(cells, plan, resolvedConfigWithSeed, matrixSize);
  const svg = renderQRCodeToSVG(ops, {
    moduleCount: totalModules,
    size: config2.options.size,
    margin: QUIET_ZONE
  }, {
    foreground: resolvedConfigWithSeed.colors.foreground,
    background: resolvedConfigWithSeed.colors.background
  }, resolvedConfigWithSeed.options.transparentBackground);
  if (!resolvedConfigWithSeed.options.skipValidation) {
    try {
      await assertScanReliability(svg, config2.data);
    } catch (err) {
      if (err instanceof ScanReliabilityError) {
        const fallbackConfig = {
          data: config2.data,
          style: {
            preset: "architectural-minimal"
          },
          colors: config2.colors,
          options: {
            ...config2.options,
            seed: generateSeed(),
            skipValidation: false
          }
        };
        return generate(fallbackConfig);
      }
      throw err;
    }
  }
  const moduleSizePx = config2.options.size / totalModules;
  return new QRResultImpl({
    svg,
    ops,
    metadata: {
      version,
      errorCorrection,
      moduleCount: totalModules,
      dataModules,
      size: config2.options.size,
      margin: QUIET_ZONE,
      seed,
      preset: resolvedConfigWithSeed.style.preset
    },
    expectedPayload: config2.data,
    matrix: rawMatrix,
    totalModules,
    moduleSizePx,
    colors: resolvedConfigWithSeed.colors,
    transparentBackground: resolvedConfigWithSeed.options.transparentBackground
  });
}
var CofoundrMatrix = class {
  /**
   * Generate a QR code from the given options.
   */
  static async generate(options) {
    return generate(options);
  }
  /** Build a URL payload. */
  static buildURL(url) {
    return buildURLPayload(url);
  }
  /** Build a vCard payload. */
  static buildVCard(fields) {
    return buildVCardPayload(fields);
  }
  /** Build a Wi-Fi configuration payload. */
  static buildWiFi(fields) {
    return buildWiFiPayload(fields);
  }
  /** Build a plain text payload. */
  static buildText(text) {
    return buildTextPayload(text);
  }
};

// dist-php/vesk/node-api-reference/qr.js
import { parseCookies as __veskParseCookies, assertSameOrigin as __veskAssertSameOrigin, runHooks as __veskRunHooks, toHeadersMap as __veskToHeadersMap, DEFAULT_MAX_BODY_BYTES as __veskMaxBodyBytes, installTypedRequestHelpers as __veskInstallTypedHelpers } from "../runtime.js";
import { VeskResponse as __veskVeskResponse } from "../runtime.js";
var VARIANT_CONFIG = {
  "shape-square": {
    style: { preset: "architectural", module: "square", connectors: true, microDetails: true },
    options: { seed: 42 }
  },
  "shape-small-square": {
    style: { preset: "architectural", module: "small-square", connectors: true, microDetails: true },
    options: { seed: 42 }
  },
  "shape-rounded-square": {
    style: { preset: "architectural", module: "rounded-square", connectors: true, microDetails: true },
    options: { seed: 42 }
  },
  "shape-micro-square": {
    style: { preset: "architectural", module: "micro-square", connectors: true, microDetails: true },
    options: { seed: 42 }
  },
  "shape-circle": {
    style: { preset: "architectural", module: "circle", connectors: true, microDetails: true },
    options: { seed: 42 }
  },
  "shape-rectangle": {
    style: { preset: "architectural", module: "rectangle", connectors: true, microDetails: true },
    options: { seed: 42 }
  },
  "shape-combination": {
    style: { preset: "architectural", module: "combination", connectors: true, microDetails: true },
    options: { seed: 42 }
  },
  "preset-architectural": {
    style: { preset: "architectural" },
    options: { seed: 42 }
  },
  "preset-minimal": {
    style: { preset: "architectural-minimal" },
    options: { seed: 42 }
  },
  "preset-technical": {
    style: { preset: "architectural-technical" },
    options: { seed: 42 }
  },
  "preset-micro": {
    style: { preset: "architectural-micro" },
    options: { seed: 42 }
  },
  "preset-structural": {
    style: { preset: "architectural-structural" },
    options: { seed: 42 }
  },
  "preset-monochrome": {
    style: { preset: "architectural-monochrome" },
    options: { seed: 42 }
  },
  "ec-L": { options: { errorCorrection: "L", seed: 42 } },
  "ec-M": { options: { errorCorrection: "M", seed: 42 } },
  "ec-Q": { options: { errorCorrection: "Q", seed: 42 } },
  "ec-H": { options: { errorCorrection: "H", seed: 42 } },
  "custom-colors": {
    style: { preset: "architectural" },
    colors: { foreground: "#FF6B35", background: "#2C3E50" },
    options: { seed: 42 }
  },
  monochrome: {
    style: { preset: "architectural-monochrome" },
    options: { seed: 42 }
  }
};
async function GET(req) {
  const { searchParams } = new URL(req.url);
  const variant = searchParams.get("variant") || "shape-rounded-square";
  const data = searchParams.get("data") || "https://cofoundr.ng/variants";
  const seed = Number(searchParams.get("seed") || 42);
  const size = Number(searchParams.get("size") || 240);
  const config2 = VARIANT_CONFIG[variant] || VARIANT_CONFIG["shape-rounded-square"];
  const qr = await CofoundrMatrix.generate({
    data,
    style: config2.style,
    colors: config2.colors,
    options: { ...config2.options, seed, size }
  });
  const svg = qr.toSVG();
  return new Response(svg, {
    headers: { "content-type": "image/svg+xml" }
  });
}
globalThis.VeskResponse = __veskVeskResponse;
async function mw_0(ctx, next) {
  ctx.set("user", { id: 1, name: "Alice" });
  ctx.set("db", { query: () => "db-result" });
  ctx.set("startTime", Date.now());
  console.log("user: ", ctx.get("user"));
  const session = ctx.cookies?.get ? ctx.cookies.get("session") : ctx.cookie?.("session");
  if (session) ctx.header?.("x-session-seen", session);
  const eventSession = ctx.get("eventSession");
  if (eventSession) ctx.header?.("x-event-session-seen", String(eventSession));
  const eventSessionDirect = ctx.get("eventSessionDirect");
  if (eventSessionDirect) ctx.header?.("x-event-session-direct", String(eventSessionDirect));
  ctx.header?.("x-header-map", ctx.headers instanceof Map ? "1" : "0");
  ctx.header?.("x-header-size", String(ctx.headers.size));
  const probeHeader = ctx.headers.get("x-probe");
  if (probeHeader) ctx.header?.("x-header-probe", probeHeader);
  const eventHeader = ctx.get("eventHeader");
  if (eventHeader) ctx.header?.("x-event-header-seen", String(eventHeader));
  ctx.header?.("x-event-header-map", ctx.get("eventHeaderIsMap") ? "1" : "0");
  const previousRouteFromContext = ctx.previousRoute;
  const previousRouteSource = ctx.previousRouteInfo.source;
  if (previousRouteFromContext) ctx.header?.("x-previous-route-ctx", previousRouteFromContext);
  if (previousRouteSource) ctx.header?.("x-previous-route-source", previousRouteSource);
  if (ctx.url.pathname === "/api/previous-route" && ctx.url.searchParams.get("set") === "1") {
    ctx.previousRoute = "/set-by-middleware";
  }
  if (ctx.url.pathname === "/api/mw-rewrite") {
    return next(ctx.url.searchParams.get("to") || "/api/mw-rewrite-target");
  }
  if (ctx.url.pathname === "/mw-rewrite") {
    return next("/mw-rewrite-target");
  }
  if (ctx.url.pathname === "/mw-page-to-api") {
    return next("/api/mw-rewrite-target");
  }
  if (ctx.url.pathname === "/mw-cookie" || ctx.url.pathname === "/api/mw-cookie") {
    const res = await next();
    if (res) {
      res.setCookie("mw_seen", "1", { path: "/", httpOnly: false, secure: false });
      res.setCookie("mw_clear", "x", { path: "/" });
      res.clearCookie("mw_clear", { path: "/" });
      res.headers.set("x-mw", "ok");
    }
    return res;
  }
  return next();
}
var __mwChain = [mw_0];
var __mwVeskResponse = typeof VeskResponse !== "undefined" && VeskResponse ? VeskResponse : globalThis.VeskResponse || null;
function __mwMakeResponse(body, init) {
  try {
    if (__mwVeskResponse) return new __mwVeskResponse(body, init);
  } catch {
  }
  return new Response(body, init);
}
function __mwCloneResponse(res) {
  if (!res || !(res instanceof Response)) return res;
  const init = { status: res.status, statusText: res.statusText, headers: new Headers(res.headers) };
  let out;
  try {
    out = __mwVeskResponse ? new __mwVeskResponse(res.body, init) : new Response(res.body, init);
  } catch {
    out = new Response(res.body, init);
  }
  try {
    if (Array.isArray(res._cookieHeaders)) {
      if (Array.isArray(out._cookieHeaders)) out._cookieHeaders.push(...res._cookieHeaders);
      else out._cookieHeaders = [...res._cookieHeaders];
    }
    if (res._secHeaders && typeof res._secHeaders === "object") out._secHeaders = { ...out._secHeaders && typeof out._secHeaders === "object" ? out._secHeaders : {}, ...res._secHeaders };
    if (res._finalStatus != null && out._finalStatus == null) out._finalStatus = res._finalStatus;
  } catch {
  }
  if (typeof out.build === "function") try {
    out.build();
  } catch {
  }
  return out;
}
function __mwBindResult(data, schema) {
  if (schema && typeof schema.safeParse === "function") {
    try {
      const r = schema.safeParse(data);
      if (r && typeof r === "object" && "success" in r) return r.success ? { data: r.data } : { error: r.error };
    } catch (e) {
      return { error: e };
    }
  }
  return { data };
}
var __PREVIOUS_ROUTE_HEADER = "x-vesk-previous-route";
var __RETURN_TO_HEADER = "x-return-to";
var __REFERRER_HEADER = "referer";
function __mwReadHeader(headers, name) {
  if (!headers) return null;
  try {
    if (typeof headers.get === "function") {
      const value2 = headers.get(name);
      return value2 == null || value2 === "" ? null : String(value2);
    }
  } catch {
  }
  const value = headers[name];
  if (value == null) return null;
  return Array.isArray(value) ? value.join(", ") : String(value);
}
function __mwRelevantHeaders(headers) {
  const out = /* @__PURE__ */ new Map();
  for (const name of [__PREVIOUS_ROUTE_HEADER, __RETURN_TO_HEADER, __REFERRER_HEADER]) {
    const value = __mwReadHeader(headers, name);
    if (value != null) out.set(name, value);
  }
  return out;
}
function __mwPreviousOrigin(url) {
  const raw = String(url && url.href || url || "http://vesk.local");
  try {
    return new URL(raw, "http://vesk.local").origin;
  } catch {
    return "http://vesk.local";
  }
}
function __mwSameRouteOrigin(value, base) {
  if (value.protocol !== base.protocol) return false;
  const host = (name) => {
    const lower = String(name).toLowerCase();
    return lower === "localhost" || lower === "127.0.0.1" || lower === "::1" || lower === "[::1]" ? "loopback" : lower;
  };
  const port = (url) => url.port || (url.protocol === "https:" ? "443" : "80");
  const valueHost = host(value.hostname);
  if (valueHost !== host(base.hostname)) return false;
  const valuePort = port(value);
  const basePort = port(base);
  if (valuePort === basePort) return true;
  return valueHost === "loopback" && (valuePort === "80" || basePort === "80");
}
function __mwSanitizePreviousRoute(value, origin) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  const backslash = String.fromCharCode(92);
  if (!raw || raw[0] === backslash) return null;
  if (raw.startsWith("//") || raw.startsWith("/" + backslash)) return null;
  const isPath = raw.charCodeAt(0) === 47;
  if (!isPath && raw.indexOf(":") === -1) return null;
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code < 32 || code === 127) return null;
  }
  try {
    const base = new URL(origin);
    const parsed = new URL(raw, base);
    if (!__mwSameRouteOrigin(parsed, base)) return null;
    if (parsed.pathname.startsWith("//") || parsed.pathname.startsWith("/" + backslash)) return null;
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return null;
  }
}
function __mwResolvePreviousRoute(headers, url, origin) {
  const relevant = __mwRelevantHeaders(headers);
  const query = { next: null, returnTo: null };
  try {
    const parsed = new URL(String(url && url.href || url || "http://vesk.local"), origin);
    query.next = parsed.searchParams.get("next");
    query.returnTo = parsed.searchParams.get("returnTo");
  } catch {
  }
  const candidates = [
    [__PREVIOUS_ROUTE_HEADER, relevant.get(__PREVIOUS_ROUTE_HEADER)],
    [__RETURN_TO_HEADER, relevant.get(__RETURN_TO_HEADER)],
    ["query", query.next || query.returnTo],
    [__REFERRER_HEADER, relevant.get(__REFERRER_HEADER)]
  ];
  for (const [source, value] of candidates) {
    const route = __mwSanitizePreviousRoute(value, origin);
    if (route) return { route, source, headers: relevant };
  }
  return { route: null, source: null, headers: relevant };
}
function __mwAttachCtx(ctx) {
  let __mwCookieValues = null;
  if (!(ctx.headers instanceof Map)) {
    const __hSource = ctx.headers || ctx.request && ctx.request.headers;
    const __hMap = /* @__PURE__ */ new Map();
    if (__hSource) {
      try {
        if (typeof __hSource.forEach === "function" && typeof __hSource.get === "function") {
          __hSource.forEach((value, name) => __hMap.set(String(name).toLowerCase(), String(value)));
        } else if (typeof __hSource.entries === "function") {
          for (const [name, value] of __hSource.entries()) __hMap.set(String(name).toLowerCase(), Array.isArray(value) ? value.join(", ") : String(value));
        } else {
          for (const name of Object.keys(__hSource)) {
            const value = __hSource[name];
            if (value !== void 0 && value !== null) __hMap.set(name.toLowerCase(), Array.isArray(value) ? value.join(", ") : String(value));
          }
        }
      } catch {
      }
    }
    ctx.headers = __hMap;
  }
  if (!Array.isArray(ctx.errors)) ctx.errors = [];
  if (typeof ctx.error !== "function") ctx.error = (err) => {
    ctx.errors.push({ error: err });
    return err;
  };
  if (!ctx.__pendingHeaders) ctx.__pendingHeaders = {};
  if (ctx.cookies && typeof ctx.cookies.get !== "function") {
    try {
      __mwCookieValues = Object.assign({}, ctx.cookies);
      Object.defineProperty(ctx.cookies, "get", { value: (name) => {
        const value = ctx.cookies[name];
        return typeof value === "function" && Object.prototype.hasOwnProperty.call(__mwCookieValues, name) ? __mwCookieValues[name] : value;
      }, enumerable: false, configurable: true });
    } catch {
    }
  }
  if (typeof ctx.cookie !== "function") ctx.cookie = (name) => {
    if (ctx.cookies && typeof ctx.cookies.get === "function") return ctx.cookies.get(name);
    const value = ctx.cookies ? ctx.cookies[name] : void 0;
    return __mwCookieValues && typeof value === "function" && Object.prototype.hasOwnProperty.call(__mwCookieValues, name) ? __mwCookieValues[name] : value;
  };
  if (typeof ctx.getHeader !== "function") ctx.getHeader = (name) => ctx.request && ctx.request.headers ? ctx.request.headers.get(String(name)) : null;
  if (typeof ctx.header !== "function") ctx.header = (name, value) => {
    const key = String(name).toLowerCase();
    if (value == null) delete ctx.__pendingHeaders[key];
    else ctx.__pendingHeaders[key] = String(value);
  };
  const __mwPreviousOriginValue = __mwPreviousOrigin(ctx.url);
  const __mwPreviousUrlValue = ctx.url;
  let __mwPreviousRouteOverride = null;
  const __mwPreviousInfo = () => __mwResolvePreviousRoute(ctx.headers, __mwPreviousUrlValue, __mwPreviousOriginValue);
  try {
    Object.defineProperty(ctx, "previousRoute", {
      configurable: true,
      enumerable: true,
      get: () => __mwPreviousRouteOverride !== null ? __mwPreviousRouteOverride : __mwPreviousInfo().route,
      set: (value) => {
        const safe = __mwSanitizePreviousRoute(value, __mwPreviousOriginValue);
        __mwPreviousRouteOverride = safe;
        ctx.header(__PREVIOUS_ROUTE_HEADER, safe);
      }
    });
    Object.defineProperty(ctx, "previousRouteInfo", {
      configurable: true,
      enumerable: true,
      get: () => {
        const info = __mwPreviousInfo();
        if (__mwPreviousRouteOverride === null) return info;
        return { route: __mwPreviousRouteOverride, source: __PREVIOUS_ROUTE_HEADER, headers: info.headers };
      }
    });
    Object.defineProperty(ctx, "previousRouteHeaders", {
      configurable: true,
      enumerable: true,
      get: () => __mwPreviousInfo().headers
    });
  } catch {
  }
  if (typeof ctx.status !== "function") ctx.status = (code) => __mwCloneResponse(__mwMakeResponse(null, { status: code }));
  if (typeof ctx.json !== "function") ctx.json = (body, init) => {
    const headers = Object.assign({ "Content-Type": "application/json" }, init && init.headers || {});
    try {
      if (__mwVeskResponse && typeof __mwVeskResponse.json === "function") {
        return __mwCloneResponse(__mwVeskResponse.json(body, Object.assign({}, init, { headers })));
      }
    } catch {
    }
    return __mwCloneResponse(new Response(JSON.stringify(body), Object.assign({}, init, { headers })));
  };
  if (typeof ctx.text !== "function") ctx.text = (body, init) => __mwCloneResponse(__mwMakeResponse(body, init));
  if (typeof ctx.html !== "function") ctx.html = (body, init) => {
    const headers = Object.assign({ "Content-Type": "text/html; charset=utf-8" }, init && init.headers || {});
    return __mwCloneResponse(__mwMakeResponse(body, Object.assign({}, init, { headers })));
  };
  if (typeof ctx.redirect !== "function") ctx.redirect = (url, status) => __mwCloneResponse(__mwMakeResponse(null, { status: status || 302, headers: { Location: url } }));
  if (typeof ctx.shouldBindQuery !== "function") ctx.shouldBindQuery = (schema) => {
    try {
      const data = ctx.url ? Object.fromEntries(ctx.url.searchParams.entries()) : {};
      return __mwBindResult(data, schema);
    } catch (e) {
      return { error: e };
    }
  };
  if (typeof ctx.bindQuery !== "function") ctx.bindQuery = (schema) => {
    const r = ctx.shouldBindQuery(schema);
    if (r && r.error) throw r.error;
    return r.data;
  };
  if (typeof ctx.shouldBindJSON !== "function") ctx.shouldBindJSON = async (schema) => {
    try {
      const req = ctx.request;
      const clone = req && typeof req.clone === "function" ? req.clone() : req;
      const data = clone ? await clone.json() : {};
      return __mwBindResult(data, schema);
    } catch (e) {
      return { error: e };
    }
  };
  if (typeof ctx.bindJSON !== "function") ctx.bindJSON = async (schema) => {
    const r = await ctx.shouldBindJSON(schema);
    if (r && r.error) throw r.error;
    return r.data;
  };
  return ctx;
}
function __mwApplyPending(ctx, res) {
  if (!res || !(res instanceof Response)) return res;
  const pending = ctx && ctx.__pendingHeaders;
  if (!pending) return res;
  const keys = Object.keys(pending);
  if (!keys.length) return res;
  const out = __mwCloneResponse(res);
  try {
    for (const k of keys) out.headers.set(k, pending[k]);
  } catch {
  }
  return out;
}
async function __executeMw(ctx, onLast) {
  __mwAttachCtx(ctx);
  let rewriteUrl = null;
  let __aborted = false;
  let __abortResponse = null;
  let __lastRan = false;
  if (typeof ctx.abort !== "function") ctx.abort = () => {
    __aborted = true;
  };
  if (typeof ctx.isAborted !== "function") ctx.isAborted = () => __aborted;
  if (typeof ctx.abortWithStatus !== "function") ctx.abortWithStatus = (status) => {
    __aborted = true;
    __abortResponse = __mwCloneResponse(__mwMakeResponse(null, { status }));
    return __abortResponse;
  };
  if (typeof ctx.abortWithStatusJSON !== "function") ctx.abortWithStatusJSON = (status, body) => {
    __aborted = true;
    __abortResponse = __mwCloneResponse(__mwMakeResponse(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
    return __abortResponse;
  };
  async function run(index) {
    if (__aborted) return __abortResponse;
    if (index >= __mwChain.length) {
      if (typeof onLast === "function") {
        __lastRan = true;
        return __mwCloneResponse(await onLast(rewriteUrl, ctx));
      }
      return null;
    }
    const fn = __mwChain[index];
    let nextCalled = false;
    let nextResult = null;
    async function next(rewrite) {
      if (__aborted) return __abortResponse;
      if (nextCalled) return null;
      nextCalled = true;
      if (rewrite) {
        rewriteUrl = rewrite;
        try {
          ctx.url = new URL(rewrite, ctx.url && ctx.url.href || "http://localhost");
        } catch {
        }
      }
      nextResult = await run(index + 1);
      return nextResult;
    }
    try {
      const result = await fn(ctx, next);
      if (__aborted) return __mwApplyPending(ctx, __abortResponse || __mwCloneResponse(nextResult) || __mwCloneResponse(result));
      if (result instanceof Response) return __mwApplyPending(ctx, __mwCloneResponse(result));
      if (nextResult instanceof Response) return __mwApplyPending(ctx, __mwCloneResponse(nextResult));
      if (!nextCalled) return __mwApplyPending(ctx, await run(index + 1));
      return __mwApplyPending(ctx, null);
    } catch (e) {
      try {
        ctx.errors.push({ error: e });
      } catch {
      }
      if (e && typeof e === "object" && e.name === "Redirect") {
        return __mwApplyPending(ctx, __mwCloneResponse(new Response(null, {
          status: Number(e.status) || 302,
          headers: { Location: String(e.url || "") }
        })));
      }
      if (e instanceof TypeError && /Failed to parse URL from/.test(String(e.message))) {
        const msg = String(e.message);
        const prefix = "Failed to parse URL from ";
        const start = msg.indexOf(prefix);
        const target = start === -1 ? "" : msg.slice(start + prefix.length).trim().split(" ")[0];
        return __mwApplyPending(ctx, __mwCloneResponse(new Response(null, { status: 302, headers: { Location: target } })));
      }
      if (e instanceof TypeError) {
        return __mwApplyPending(ctx, __mwCloneResponse(new Response(null, { status: 500 })));
      }
      throw e;
    }
  }
  let response = null;
  try {
    response = await run(0);
  } catch (e) {
    try {
      ctx.errors.push({ error: e });
    } catch {
    }
    response = __mwCloneResponse(new Response(null, { status: 500 }));
  }
  return { response: __mwApplyPending(ctx, __mwCloneResponse(response)), rewriteUrl, lastRan: __lastRan };
}
async function __vesk_api_handle(request) {
  const url = new URL(request.url);
  const urlParts = url.pathname.replace(/^\/api\/?/, "/").split("/").filter(Boolean);
  const method = request.method || "GET";
  const params = {};
  __veskInstallTypedHelpers(request, params, __veskMaxBodyBytes);
  const __rootLocals = globalThis.__vesk_request && globalThis.__vesk_request.locals || {};
  const __ctx = {
    request,
    params,
    url,
    locals: Object.assign({}, __rootLocals),
    headers: __veskToHeadersMap(request.headers),
    cookies: __veskParseCookies(request.headers.get("cookie") || ""),
    set(key, value) {
      this.locals[key] = value;
    },
    get(key) {
      return this.locals[key];
    }
  };
  const ctx = {
    headers: __veskToHeadersMap(request.headers),
    url: request.url,
    method,
    cookies: __ctx.cookies,
    locals: __ctx.locals
  };
  Object.defineProperty(request, "locals", {
    get: () => ctx.locals,
    enumerable: true
  });
  const prev = globalThis.__vesk_request;
  globalThis.__vesk_request = ctx;
  try {
    const __runRoute = async () => {
      try {
        const __mod = {
          GET: typeof GET === "function" ? GET : void 0,
          POST: typeof POST === "function" ? POST : void 0,
          PUT: typeof PUT === "function" ? PUT : void 0,
          PATCH: typeof PATCH === "function" ? PATCH : void 0,
          DELETE: typeof DELETE === "function" ? DELETE : void 0,
          HEAD: typeof HEAD === "function" ? HEAD : void 0,
          OPTIONS: typeof OPTIONS === "function" ? OPTIONS : void 0
        };
        const __allowed = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].filter((m) => __mod[m]);
        const __implicitHead = !__mod.HEAD && typeof __mod.GET === "function";
        if (__implicitHead && !__allowed.includes("HEAD")) {
          const __optionsAt = __allowed.indexOf("OPTIONS");
          if (__optionsAt === -1) __allowed.push("HEAD");
          else __allowed.splice(__optionsAt, 0, "HEAD");
        }
        const __isImplicitHead = method === "HEAD" && __implicitHead;
        const handler = __mod[method] || (__isImplicitHead ? __mod.GET : void 0);
        if (!handler) {
          if (method === "OPTIONS") {
            return new Response(null, { status: 204, headers: { Allow: __allowed.join(", ") } });
          }
          return new Response(JSON.stringify({ error: `Method ${method} not allowed` }), {
            status: 405,
            headers: { "Content-Type": "application/json", Allow: __allowed.join(", ") }
          });
        }
        const __routeConfig = typeof config !== "undefined" && config || {};
        if (__routeConfig.csrf !== false && method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
          try {
            __veskAssertSameOrigin({
              method,
              headers: Object.fromEntries([...request.headers.entries()].map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : v]))
            });
          } catch {
            return new Response(JSON.stringify({ error: "Cross-origin request blocked" }), {
              status: 403,
              headers: { "Content-Type": "application/json" }
            });
          }
        }
        const __declared = Number(request.headers.get("content-length") || "0");
        if (Number.isFinite(__declared) && __declared > __veskMaxBodyBytes) {
          return new Response(JSON.stringify({ error: `Request body exceeds limit (${__veskMaxBodyBytes} bytes)` }), {
            status: 413,
            headers: { "Content-Type": "application/json" }
          });
        }
        let __signal = request.signal;
        let __timeout;
        if (__routeConfig.maxDuration) {
          const __controller = new AbortController();
          __timeout = setTimeout(
            () => __controller.abort(new Error(`Request timed out after ${__routeConfig.maxDuration}s`)),
            Number(__routeConfig.maxDuration) * 1e3
          );
          __signal = __controller.signal;
          Object.defineProperty(request, "signal", { value: __signal, writable: false });
        }
        const __before = typeof beforeRequest === "undefined" ? [] : Array.isArray(beforeRequest) ? beforeRequest : [beforeRequest];
        for (const __hook of __before) {
          const __hookResult = await __hook(request, { params: Promise.resolve(params), locals: ctx.locals });
          if (__hookResult instanceof Response) return __hookResult;
        }
        let __global = await __veskRunHooks("beforeRequest", request, { params, locals: ctx.locals });
        if (__global instanceof Response) return __global;
        let __response;
        try {
          __response = await handler(request, { params: Promise.resolve(params) });
        } catch (__e) {
          const __handled = await __veskRunHooks("onError", __e, request);
          if (__handled instanceof Response) return __handled;
          throw __e;
        } finally {
          if (__timeout) clearTimeout(__timeout);
        }
        const __after = typeof afterRequest === "undefined" ? [] : Array.isArray(afterRequest) ? afterRequest : [afterRequest];
        for (const __hook of __after) {
          const __hookResult = await __hook(request, __response);
          if (__hookResult instanceof Response) __response = __hookResult;
        }
        __global = await __veskRunHooks("afterRequest", request, __response);
        if (__global instanceof Response) __response = __global;
        if (__response && typeof __response.build === "function") __response.build();
        if (method === "HEAD" && __response instanceof Response) {
          const __headHeaders = new Headers(__response.headers);
          if (__response.body && !__headHeaders.has("content-length")) {
            try {
              const __headBytes = new Uint8Array(await __response.clone().arrayBuffer());
              __headHeaders.set("content-length", String(__headBytes.byteLength));
            } catch {
            }
          }
          return new Response(null, { status: __response.status, statusText: __response.statusText, headers: __headHeaders });
        }
        if (__response instanceof Response) return __response;
        return new Response(JSON.stringify(__response), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      } catch (e) {
        const err = (
          /** @type {Error & Record<string, unknown>} */
          e
        );
        if (err.name === "Redirect") {
          return new Response(null, { status: Number(err.status) || 302, headers: { Location: String(err.url || "/") } });
        }
        if (err.name === "NotFoundError") {
          return new Response(JSON.stringify({ error: "Not Found" }), { status: 404, headers: { "Content-Type": "application/json" } });
        }
        if (err.name === "PayloadTooLargeError") {
          return new Response(JSON.stringify({ error: "Request body too large" }), { status: 413, headers: { "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify({ error: process.env.NODE_ENV === "production" ? "Internal Server Error" : err.message }), { status: 500, headers: { "Content-Type": "application/json" } });
      } finally {
        globalThis.__vesk_request = prev;
      }
    };
    if (request && request.__veskSkipMiddleware) return await __runRoute();
    const __runRewrite = async (rewrite) => {
      const dispatch = globalThis.__vesk_dispatch_rewrite;
      if (typeof dispatch !== "function") {
        return new Response(JSON.stringify({ error: "Rewrite target unavailable" }), { status: 500, headers: { "Content-Type": "application/json" } });
      }
      return await dispatch(String(rewrite), request);
    };
    const __mwResult = await __executeMw(__ctx, (rewrite) => rewrite ? __runRewrite(rewrite) : __runRoute());
    if (__mwResult.response) return __mwResult.response;
    if (__mwResult.lastRan) return new Response(null, { status: 204 });
    return await __runRoute();
  } finally {
    globalThis.__vesk_request = prev;
  }
}
export {
  GET,
  __vesk_api_handle as handle
};
