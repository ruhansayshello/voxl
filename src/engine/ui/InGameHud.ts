import { Vector3 } from '../math/Vector3';
import type { RenderCameraLike } from '../renderers/WebGLRenderer';

export interface ScreenProjectionResult {
  /** Screen X coordinate in CSS pixels [0..viewportWidth] */
  x: number;
  /** Screen Y coordinate in CSS pixels [0..viewportHeight] */
  y: number;
  /** Normalized device Z in [-1..1] */
  ndcZ: number;
  /** True when the 3D point is in front of the camera near plane and inside the frustum Z range */
  visible: boolean;
}

export interface WorldHudMarker {
  id: string;
  label: string;
  sublabel?: string;
  worldPosition: Vector3;
  color?: string;
  /** Optional health bar ratio in [0..1] */
  healthRatio?: number;
  visible?: boolean;
}

const _projVec = new Vector3();

/**
 * Projects a 3D world-space coordinate through a VOXL `PerspectiveCamera` or `OrthographicCamera`
 * into 2D screen pixel coordinates for zero-allocation in-game 3D HUD markers, health bars,
 * and gizmo handles.
 */
export function projectWorldToScreen(
  worldPos: Vector3,
  camera: RenderCameraLike,
  viewportWidth: number,
  viewportHeight: number,
  out: ScreenProjectionResult = { x: 0, y: 0, ndcZ: 0, visible: false },
): ScreenProjectionResult {
  _projVec.copy(worldPos).project(camera);

  const inFront = _projVec.z >= -1.0 && _projVec.z <= 1.0;
  const inBounds =
    inFront &&
    _projVec.x >= -1.15 &&
    _projVec.x <= 1.15 &&
    _projVec.y >= -1.15 &&
    _projVec.y <= 1.15;

  out.x = (_projVec.x * 0.5 + 0.5) * viewportWidth;
  out.y = (-_projVec.y * 0.5 + 0.5) * viewportHeight;
  out.ndcZ = _projVec.z;
  out.visible = inBounds;
  return out;
}

/**
 * InGameHud — Engine-integrated spatial & screen-space HUD manager.
 *
 * Bridges the 3D `WebGLRenderer` camera and `VoxelWorld` state with screen-space markers
 * (3D actor tags, health bars, floating telemetry pins, and game variables) inside a single
 * synchronized frame step.
 */
export class InGameHud {
  public readonly markers = new Map<string, WorldHudMarker>();
  public readonly variables = new Map<string, number | string>();
  public bannerMessage: string | null = null;

  private _markerNodes = new Map<
    string,
    { root: HTMLDivElement; titleEl: HTMLSpanElement; subEl: HTMLSpanElement }
  >();
  private _container: HTMLElement | null = null;
  private _projScratch: ScreenProjectionResult = { x: 0, y: 0, ndcZ: 0, visible: false };

  mount(container: HTMLElement): void {
    this._container = container;
    this._markerNodes.clear();
    container.innerHTML = '';
  }

  setMarker(marker: WorldHudMarker): void {
    this.markers.set(marker.id, marker);
  }

  removeMarker(id: string): void {
    this.markers.delete(id);
    const dom = this._markerNodes.get(id);
    if (dom) {
      dom.root.remove();
      this._markerNodes.delete(id);
    }
  }

  clearMarkers(): void {
    this.markers.clear();
    for (const dom of this._markerNodes.values()) {
      dom.root.remove();
    }
    this._markerNodes.clear();
  }

  setVariable(name: string, value: number | string): void {
    this.variables.set(name, value);
  }

  getVariable(name: string): number | string | undefined {
    return this.variables.get(name);
  }

  /**
   * Synchronizes all 3D world-space markers with the current camera view & projection matrix.
   * Called right after `renderer.render(scene, camera)` in the engine loop.
   */
  syncWithCamera(
    camera: RenderCameraLike,
    viewportWidth: number,
    viewportHeight: number,
  ): void {
    if (!this._container) return;

    for (const [id, marker] of this.markers.entries()) {
      let dom = this._markerNodes.get(id);
      if (!dom && typeof document !== 'undefined') {
        const root = document.createElement('div');
        root.className = 'voxl-world-marker';
        root.dataset.markerId = id;

        const titleEl = document.createElement('span');
        titleEl.className = 'voxl-world-marker-title';
        const subEl = document.createElement('span');
        subEl.className = 'voxl-world-marker-sub';

        root.appendChild(titleEl);
        root.appendChild(subEl);
        this._container.appendChild(root);
        dom = { root, titleEl, subEl };
        this._markerNodes.set(id, dom);
      }

      if (!dom) continue;

      if (marker.visible === false) {
        dom.root.style.display = 'none';
        continue;
      }

      const proj = projectWorldToScreen(
        marker.worldPosition,
        camera,
        viewportWidth,
        viewportHeight,
        this._projScratch,
      );

      if (!proj.visible) {
        dom.root.style.display = 'none';
        continue;
      }

      dom.root.style.display = 'flex';
      dom.root.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      if (dom.titleEl.textContent !== marker.label) {
        dom.titleEl.textContent = marker.label;
      }
      const nextSub = marker.sublabel ?? '';
      if (dom.subEl.textContent !== nextSub) {
        dom.subEl.textContent = nextSub;
      }
      dom.subEl.style.display = nextSub ? 'inline' : 'none';
    }
  }

  dispose(): void {
    this.clearMarkers();
    this.variables.clear();
    this._container = null;
  }
}
