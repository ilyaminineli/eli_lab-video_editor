import type { ProjectDocument } from "./types.js";

const DATABASE_NAME = "eli-lab-video-editor";
const DATABASE_VERSION = 1;
const STORE_NAME = "projects";

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed."));
  });
}

export class ProjectRepository {
  private databasePromise?: Promise<IDBDatabase>;

  private openDatabase(): Promise<IDBDatabase> {
    if (!("indexedDB" in globalThis)) return Promise.reject(new Error("This browser does not provide IndexedDB project storage."));
    if (!this.databasePromise) {
      this.databasePromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
        request.onupgradeneeded = () => {
          const database = request.result;
          if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME, { keyPath: "id" });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("Could not open local project storage."));
        request.onblocked = () => reject(new Error("Project storage is blocked by another open editor tab."));
      });
    }
    return this.databasePromise;
  }

  async save(project: ProjectDocument): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(project);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save the project."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Project save was cancelled."));
    });
  }

  async get(id: string): Promise<ProjectDocument | undefined> {
    const database = await this.openDatabase();
    const transaction = database.transaction(STORE_NAME, "readonly");
    return requestResult(transaction.objectStore(STORE_NAME).get(id)) as Promise<ProjectDocument | undefined>;
  }

  async list(): Promise<Pick<ProjectDocument, "id" | "name" | "updatedAt">[]> {
    const database = await this.openDatabase();
    const transaction = database.transaction(STORE_NAME, "readonly");
    const projects = await requestResult(transaction.objectStore(STORE_NAME).getAll()) as ProjectDocument[];
    return projects.map(({ id, name, updatedAt }) => ({ id, name, updatedAt })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}
