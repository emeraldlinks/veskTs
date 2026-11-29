import { VeskRequest, VeskResponse } from '@vesk/runtime/server'

export interface ContactFormBody {
	name: string
	email: string
	message?: string
	subscribe?: boolean
}

export async function POST(req: VeskRequest) {
	const form = await req.formDataAs<ContactFormBody>()
	return VeskResponse.json({
		ok: true,
		name: form.name,
		email: form.email,
		message: form.message ?? '',
		subscribe: form.subscribe === true || String(form.subscribe) === 'on',
	})
}
