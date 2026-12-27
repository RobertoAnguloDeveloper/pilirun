import {slot,profile} from './profiles';
import type { Backend, SavedData, StorageRequest } from './types';
export class LocalStore {
  constructor(private scope=slot,private staging=false){}
  private worker?: Worker;
  private nextId = 0;
  private pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (reason: Error) => void }
  >();
  private ready?: Promise<void>;
  private failure?: Error;
  private connect(): Promise<void> {
    return (this.ready ??= new Promise<void>((resolve, reject) => {
      const start = () => {
        this.worker = new Worker('/workers/storage.worker.js', { type: 'module',name:this.scope });
        this.worker.onmessage = (
          event: MessageEvent<{ requestId: number; result?: unknown; error?: string }>,
        ) => {
          const { requestId, result, error } = event.data;
          const callback = this.pending.get(requestId);
          if (!callback) return;
          this.pending.delete(requestId);
          if (error) callback.reject(new Error(error));
          else callback.resolve(result);
        };
        this.worker.onerror = () => {
          this.failure = new Error('No se pudo iniciar el almacenamiento. Recarga la página.');
          for (const p of this.pending.values()) p.reject(this.failure);
          this.pending.clear();
        };
        resolve();
      };
      if (navigator.locks && !this.staging) {
        void navigator.locks
          .request('pilirun-database-owner'+this.scope, { ifAvailable: true }, async (lock) => {
            if (!lock) {
              reject(
                new Error(
                  'PiliRun está abierto en otra pestaña. Ciérrala y recarga para acceder a tus creaciones.',
                ),
              );
              return;
            }
            start();
            // Browser releases this lock and the worker on document destruction.
            await new Promise<void>(() => {});
          })
          .catch(reject);
      } else start();
    }));
  }
  async request<T>(request: StorageRequest): Promise<T> {
    try{await this.connect()}catch(error){this.ready=undefined;throw error}
    if (this.failure) throw this.failure;
    return new Promise<T>((resolve, reject) => {
      const requestId = ++this.nextId;
      this.pending.set(requestId, { resolve: (result) => {
        if(!this.staging&&!['init','music-get','storage-details','scenario-assets-get'].includes(request.action)){
          try{localStorage.setItem('pili.pending.'+profile,crypto.randomUUID())}
          catch{reject(new Error('No se pudo marcar la copia pendiente. Comprueba el espacio disponible.'));return}
          window.dispatchEvent(new Event('pili-change'));
        }
        resolve(result as T);
      }, reject });
      this.worker!.postMessage({ ...request, requestId });
    });
  }
  dispose(){this.worker?.terminate()}
  init() {
    return this.request<{ backend: Backend; data: SavedData }>({ action: 'init' });
  }
}
export const localStore = new LocalStore();
