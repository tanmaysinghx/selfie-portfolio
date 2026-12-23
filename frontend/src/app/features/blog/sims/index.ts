import { ApplicationRef, ComponentRef, EnvironmentInjector, Type, createComponent } from '@angular/core';
import type { SimName } from '../markdown';

/** Each simulation is its own chunk, so only posts that use one download it. */
const LOADERS: Record<SimName, () => Promise<Type<unknown>>> = {
  'fan-out': () => import('./fan-out.component').then(m => m.FanOutComponent),
  stampede: () => import('./stampede.component').then(m => m.StampedeComponent),
  tatkal: () => import('./tatkal.component').then(m => m.TatkalComponent)
};

/** Replaces every ```sim``` placeholder with its live component. The caller destroys the returned refs. */
export async function mountSimulations(root: HTMLElement, appRef: ApplicationRef, environmentInjector: EnvironmentInjector): Promise<ComponentRef<unknown>[]> {
  const mounted = await Promise.all(Array.from(root.querySelectorAll<HTMLElement>('[data-sim]'), async hostElement => {
    try {
      const component = await LOADERS[hostElement.dataset['sim'] as SimName]();
      // The reader may have moved to another post while the chunk loaded.
      if (!hostElement.isConnected) return null;
      const ref = createComponent(component, { environmentInjector, hostElement });
      appRef.attachView(ref.hostView);
      ref.changeDetectorRef.detectChanges();
      return ref;
    } catch (err) {
      console.warn('Error loading simulation:', err);
      hostElement.innerHTML = '<p class="blog-error">This simulation couldn\'t load. Refresh the page to try again.</p>';
      return null;
    }
  }));
  return mounted.filter(ref => ref !== null);
}
