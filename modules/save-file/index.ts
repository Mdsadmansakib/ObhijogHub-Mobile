import { requireOptionalNativeModule } from 'expo';

type SaveFile = { save(source: string, name: string, mimeType: string): Promise<boolean> };

/** Android only; null on an iPhone, on web and in Expo Go. */
export default requireOptionalNativeModule<SaveFile>('SaveFile');
