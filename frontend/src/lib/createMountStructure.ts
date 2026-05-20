import type { FileItem } from '../types';

/** Build a WebContainer `FileSystemTree` from the in-memory file explorer model. */
export function createMountStructure(files: FileItem[]): Record<string, unknown> {
  const mountStructure: Record<string, unknown> = {};

  const processFile = (file: FileItem, isRootFolder: boolean): unknown => {
    if (file.type === 'folder') {
      mountStructure[file.name] = {
        directory: file.children
          ? Object.fromEntries(
              file.children.map((child) => [child.name, processFile(child, false)])
            )
          : {},
      };
    } else if (file.type === 'file') {
      if (isRootFolder) {
        mountStructure[file.name] = {
          file: {
            contents: file.content || '',
          },
        };
      } else {
        return {
          file: {
            contents: file.content || '',
          },
        };
      }
    }

    return mountStructure[file.name];
  };

  files.forEach((file) => processFile(file, true));

  return mountStructure;
}
