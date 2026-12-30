/** Loads a file of a message with the signed-in user's rights. Each page provides its own. */
export abstract class FileLoader {
  abstract loadFile(id: number): Promise<Blob>
}

export type LoadBlob = () => Promise<Blob>
