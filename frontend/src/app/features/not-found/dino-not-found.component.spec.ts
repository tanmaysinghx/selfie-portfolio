import { TestBed } from '@angular/core/testing';
import { DinoNotFoundComponent } from './dino-not-found.component';
import { PageLayoutService } from '../../core/services/page-layout.service';

describe('Dinosaur page controls', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 7));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    TestBed.configureTestingModule({ imports: [DinoNotFoundComponent] });
  });
  afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

  it('starts with Space, prevents scrolling, pauses and resumes', async () => {
    const fixture = TestBed.createComponent(DinoNotFoundComponent);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    expect(component.scene().status).toBe('ready');
    const space = new KeyboardEvent('keydown', { code: 'Space', key: ' ', cancelable: true });
    window.dispatchEvent(space);
    expect(space.defaultPrevented).toBe(true);
    expect(component.scene().status).toBe('running');
    expect(requestAnimationFrame).toHaveBeenCalled();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p' }));
    expect(component.scene().status).toBe('paused');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }));
    expect(component.scene().status).toBe('running');
  });

  it('jumps on press, once per tap, and leaves focused controls alone', async () => {
    const fixture = TestBed.createComponent(DinoNotFoundComponent);
    await fixture.whenStable();
    const act = vi.spyOn(fixture.componentInstance, 'act');
    const runway: HTMLElement = fixture.nativeElement.querySelector('[role="button"]');
    runway.dispatchEvent(new MouseEvent('pointerdown', { button: 0, bubbles: true }));
    runway.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
    expect(act).toHaveBeenCalledTimes(1);

    const button = document.body.appendChild(document.createElement('button'));
    const space = new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true });
    button.dispatchEvent(space);
    button.remove();
    expect(space.defaultPrevented).toBe(false);
    expect(act).toHaveBeenCalledTimes(1);
  });

  it('supports tap, pauses on focus loss, and cleans up when leaving', async () => {
    const fixture = TestBed.createComponent(DinoNotFoundComponent);
    await fixture.whenStable();
    const layout = TestBed.inject(PageLayoutService);
    expect(layout.immersive()).toBe(true);
    expect(fixture.nativeElement.querySelectorAll('a')).toHaveLength(0);
    fixture.nativeElement.querySelector('[role="button"]').click();
    expect(fixture.componentInstance.scene().status).toBe('running');
    window.dispatchEvent(new Event('blur'));
    expect(fixture.componentInstance.scene().status).toBe('paused');
    fixture.componentInstance.act();
    fixture.destroy();
    expect(cancelAnimationFrame).toHaveBeenCalledWith(7);
    expect(layout.immersive()).toBe(false);
  });
});
