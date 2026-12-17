import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

/** Resize to <=1024px long edge and return base64 JPEG (no data: prefix). */
export async function prepareImages(uris: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const uri of uris) {
    const probe = await manipulateAsync(uri, [], { format: SaveFormat.JPEG });
    const resize = probe.width >= probe.height ? { width: 1024 } : { height: 1024 };
    const img = await manipulateAsync(uri, probe.width > 1024 || probe.height > 1024 ? [{ resize }] : [], {
      compress: 0.7,
      format: SaveFormat.JPEG,
      base64: true,
    });
    if (!img.base64) throw new Error('no base64');
    out.push(img.base64);
  }
  return out;
}
