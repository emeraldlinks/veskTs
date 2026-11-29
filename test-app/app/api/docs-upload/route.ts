import { VeskRequest, VeskResponse } from '@vesk/runtime/server'

export interface UploadFormBody {
	title: string
	avatar: File
	tags?: string[]
}

export async function POST(req: VeskRequest) {
	const form = await req.formDataAs<UploadFormBody>()
	const tags = Array.isArray(form.tags) ? form.tags : form.tags ? [form.tags] : []
	const avatar = form.avatar
	return VeskResponse.json({
		ok: true,
		title: form.title,
		tags,
		file: avatar instanceof File ? { name: avatar.name, size: avatar.size, type: avatar.type } : null,
	})
}
