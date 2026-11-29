import { VeskRequest, VeskResponse } from '@vesk/runtime/server'

export async function POST(req: VeskRequest) {
	const avatar = await req.file('avatar', { maxFileSize: 1024 })
	if (avatar instanceof Response) return avatar
	return VeskResponse.json({
		ok: true,
		avatar: { name: avatar.name, size: avatar.size, type: avatar.type },
		bytes: (await avatar.bytes()).length,
	})
}

export async function PUT(req: VeskRequest) {
	const photos = await req.files('photos', { maxFiles: 3, required: false })
	if (photos instanceof Response) return photos
	return VeskResponse.json({
		ok: true,
		photos: photos.map(file => ({ name: file.name, size: file.size })),
	})
}
