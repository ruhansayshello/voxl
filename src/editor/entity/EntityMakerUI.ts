/**
 * EntityMakerUI.ts — Pure-Voxel Entity Studio, 2D-Style Flipbook Onion-Skin Animator,
 * Visual Body Parts Picker & Unified Behavior Sandbox UI
 *
 * 100% Zero External Dependencies & Potato-PC Friendly:
 * - Simplified Build Mode: Single Block, Box Drag, Line Drag, Paint Color (recolor-only),
 *   Fill Region, Eraser + 32-Color Character Palette + X/Y/Z Mirror + Undo/Redo.
 * - Visual Body Parts Grid: Replaces messy indented Part Tree with 1-click limb/wheel/prop
 *   presets, visual cards, direct 3D part clicking, and optional Isolate mode.
 * - Flipbook Onion-Skin Animator: Click "+ New Animation", pose limbs directly in 3D in front
 *   of the previous frame's translucent Onion Skin, click "+ Add Frame", and watch the engine
 *   auto-tween smoothly from Start -> Frame 2 -> Frame 3 -> Loop!
 * - Unified "Animation Player" Behavior: One reusable behavior to play any animation clip.
 */

import {
  BoxGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  Vector3,
  VoxelWorld,
} from '../../engine';
import {
  buildVoxelPartGeometry,
  clonePartSnapshot,
  computeEntityStats,
  createBlankEntityAsset,
  createCustomVoxelPart,
  createQuickPresetPart,
  createTrophyTruckEntity,
  createVoxelHeroEntity,
  duplicateVoxelPart,
  ENTITY_VOXEL_PALETTE,
  EntityBehaviorTypeId,
  EntityCustomPartPlacement,
  EntityCustomPartShape,
  EntityQuickPartPreset,
  getEntityMaterial,
  JointAxis,
  JointType,
  VoxelEntityAsset,
  VoxelGridScale,
  VoxelPart,
  VoxelPartSnapshot,
} from './VoxelEntityModel';
import {
  computeDragPreviewCells,
  computeSculptGhostCursors,
  EntityHistoryStack,
  EntitySculptEngine,
  EntitySculptToolId,
  PartVoxelRaycastHit,
  raycastActiveVoxelPart,
  raycastAllEntityParts,
  SymmetryAxes,
} from './EntitySculptTools';
import {
  addFlipbookPoseFrame,
  buildPivotPinDescriptors,
  computeCameraAlignedPoseDrag,
  computeCameraAlignedPositionDrag,
  createNewAnimationClip,
  deleteFlipbookPoseFrame,
  duplicateFlipbookPoseFrame,
  EntityPoseBuffer,
  evaluateAnimationClipIntoPose,
  getOnionSkinFrameTime,
  mirrorFlipbookPoseFrame,
  rebalanceFlipbookClip,
  setFlipbookFramePartTransform,
} from './PivotAndAnimationRig';
import {
  createEntityBehaviorConfig,
  ENTITY_BEHAVIOR_CATALOG,
  ENTITY_BEHAVIOR_LIST,
  EntitySandboxRuntime,
  SandboxInputState,
} from './BehaviorAttachmentSystem';
import { deserializeVoxelEntity, serializeVoxelEntity } from './EntitySerializer';

export type EntityMakerSubMode = 'sculpt' | 'animate' | 'sandbox';
export type EntitySyncAction = 'spawn_new' | 'apply_selected' | 'save';

export interface EntityMakerHost {
  stageGroup: Group;
  world?: VoxelWorld;
  computeCameraRay: (clientX: number, clientY: number) => { origin: Vector3; direction: Vector3 };
  getKeysDown: () => Set<string>;
  onStatusMessage?: (msg: string) => void;
  onEntitySyncedToWorld?: (entity: VoxelEntityAsset, action: EntitySyncAction) => void;
  getSelectedWorldEntityName?: () => string;
}

function countPartVoxels(part: VoxelPart): number {
  let count = 0;
  for (let i = 0; i < part.voxels.length; i++) {
    if (part.voxels[i] !== 0) count++;
  }
  return count;
}

interface PartMeshRuntime {
  partId: string;
  pivotGroup: Group;
  mesh: Mesh;
  onionGroup: Group;
  onionMesh: Mesh;
}

interface ActiveDragSculpt {
  tool: 'box' | 'line' | 'paint' | 'eraser';
  partId: string;
  startCell: [number, number, number];
  currentCell: [number, number, number];
  beforeSnapshot: VoxelPartSnapshot;
  paintedAny: boolean;
}

interface ActivePoseDrag {
  partId: string;
  startX: number;
  startY: number;
  baseRot: [number, number, number];
  basePos: [number, number, number];
  camRight: [number, number, number];
  camUp: [number, number, number];
  camForward: [number, number, number];
  depthDrag: boolean;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Record<string, unknown>,
  children?: Array<Node | string | null | undefined> | string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null) continue;
      if (k === 'className') node.className = String(v);
      else if (k === 'style' && typeof v === 'object') {
        Object.assign(node.style, v);
      } else if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      } else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'value') {
        (node as unknown as Record<string, unknown>)[k] = v;
      } else {
        node.setAttribute(k, String(v));
      }
    }
  }
  if (typeof children === 'string') {
    node.textContent = children;
  } else if (Array.isArray(children)) {
    for (const c of children) {
      if (c === null || c === undefined) continue;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
  }
  return node;
}

function partRoleIconSvg(part: VoxelPart): string {
  const id = part.id.toLowerCase();
  if (part.jointType === 'WheelAxle' || id.includes('wheel')) {
    return `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="1.8"/></svg>`;
  }
  if (id.includes('head')) {
    return `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="10" height="10" rx="2"/><circle cx="6.2" cy="7.5" r="0.9" fill="currentColor"/><circle cx="9.8" cy="7.5" r="0.9" fill="currentColor"/></svg>`;
  }
  if (id.includes('arm') || id.includes('leg')) {
    return `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5.5" y="2" width="5" height="12" rx="1.5"/><line x1="5.5" y1="6" x2="10.5" y2="6"/></svg>`;
  }
  if (part.parentId === null) {
    return `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2.5" y="3" width="11" height="10" rx="1.5"/><line x1="8" y1="3" x2="8" y2="13"/></svg>`;
  }
  return `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8 2.5L13 5.5V10.5L8 13.5L3 10.5V5.5Z"/></svg>`;
}

export class EntityMakerUI {
  private readonly host: EntityMakerHost;
  private readonly rootEl: HTMLDivElement;

  // Entity State (public for VoxlWorkbench Exporter integration)
  public entity: VoxelEntityAsset = createVoxelHeroEntity();
  private activeSubMode: EntityMakerSubMode = 'sculpt';
  private selectedPartId: string = 'torso';
  private isolateSelectedPart = false;
  private showAdvancedJoints = false;
  private creatingNewPart = false;
  private newPartDraftName = '';
  private newPartDraftParentId = '';
  private newPartDraftShape: EntityCustomPartShape = 'cube';
  private newPartDraftPlacement: EntityCustomPartPlacement = 'back';

  // Simplified Sculpt & Paint State
  private activeTool: EntitySculptToolId = 'box';
  private activeMaterialId = 11;
  private symmetry: SymmetryAxes = { x: true, y: false, z: false };
  private readonly sculptEngine = new EntitySculptEngine();
  private readonly history = new EntityHistoryStack();
  private hoveredHit: PartVoxelRaycastHit | null = null;
  private activeDragSculpt: ActiveDragSculpt | null = null;

  // 2D-Style Flipbook Onion-Skin Animation State
  private selectedClipId = 'walk';
  private activePoseIndex = 0;
  private animFrame = 0;
  private animPlaying = false;
  private onionSkinEnabled = true;
  private creatingNewClip = false;
  private poseDragMode: 'rotate' | 'move' = 'rotate';
  private activePoseDrag: ActivePoseDrag | null = null;
  private readonly poseBuffer = new EntityPoseBuffer(64);
  private readonly onionPoseBuffer = new EntityPoseBuffer(64);

  // Live Physics Sandbox State
  private readonly sandbox = new EntitySandboxRuntime();
  private visible = false;
  private behaviorModalOpen = false;
  private exportModalOpen = false;
  private statusMessage =
    'Box Drag / Line Drag across the grid, Paint Color to recolor, or click any part in 3D.';

  // 3D Stage Scene Graph
  public readonly stageGroup: Group;
  private readonly entityRootGroup = new Group();
  private readonly onionRootGroup = new Group();
  private readonly pivotPinsGroup = new Group();
  private readonly ghostCellsGroup = new Group();
  private readonly debrisGroup = new Group();
  private readonly waterPlaneMesh: Mesh;

  private readonly partMeshes = new Map<string, PartMeshRuntime>();
  private readonly voxelMaterial = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.08,
  });
  private readonly selectedPartMaterial = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.65,
    metalness: 0.1,
    emissive: 0x1e1808,
  });
  private readonly onionMaterial = new MeshLambertMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  private readonly ghostPrimaryMat = new MeshBasicMaterial({ color: 0xf59e0b, wireframe: true });
  private readonly ghostMirrorMat = new MeshBasicMaterial({ color: 0x38bdf8, wireframe: true });
  private readonly ghostPaintMat = new MeshBasicMaterial({ color: 0x10b981, wireframe: true });
  private readonly ghostEraseMat = new MeshBasicMaterial({ color: 0xef4444, wireframe: true });
  private readonly ghostUnitBox = new BoxGeometry(1, 1, 1);
  private readonly ghostPool: Mesh[] = [];
  private readonly debrisGeom = new BoxGeometry(1, 1, 1);
  private readonly debrisPool: Mesh[] = [];

  // UI Mount Containers
  private readonly topBarMount: HTMLDivElement;
  private readonly leftPanelMount: HTMLDivElement;
  private readonly rightPanelMount: HTMLDivElement;
  private readonly timelineDockMount: HTMLDivElement;
  private readonly statusLineMount: HTMLDivElement;
  private readonly modalLayerMount: HTMLDivElement;
  private leftPinned = false;
  private rightPinned = false;
  private timelinePinned = false;

  private readonly keydownHandler: (e: KeyboardEvent) => void;

  constructor(container: HTMLElement, host: EntityMakerHost) {
    this.host = host;
    this.stageGroup = host.stageGroup;

    this.stageGroup.visible = false;
    this.stageGroup.add(this.buildStudioFloorAndScaleGrid());
    this.stageGroup.add(this.entityRootGroup);
    this.stageGroup.add(this.onionRootGroup);
    this.stageGroup.add(this.pivotPinsGroup);
    this.stageGroup.add(this.ghostCellsGroup);
    this.stageGroup.add(this.debrisGroup);

    // Translucent water test plane for Buoyancy behavior preview
    const waterMat = new MeshLambertMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.waterPlaneMesh = new Mesh(new PlaneGeometry(12, 12), waterMat);
    this.waterPlaneMesh.rotation.x = -Math.PI / 2;
    this.waterPlaneMesh.position.set(0, 0.5, 0);
    this.waterPlaneMesh.visible = false;
    this.stageGroup.add(this.waterPlaneMesh);

    // Pre-allocate wireframe ghost cube pool for Box Drag & Line Drag previews
    for (let i = 0; i < 320; i++) {
      const wire = new Mesh(this.ghostUnitBox, this.ghostPrimaryMat);
      wire.visible = false;
      this.ghostPool.push(wire);
      this.ghostCellsGroup.add(wire);
    }

    // Pre-allocate debris cube pool for sandbox grenade explosions
    for (let i = 0; i < 120; i++) {
      const m = new Mesh(
        this.debrisGeom,
        new MeshLambertMaterial({ color: 0xf59e0b })
      );
      m.visible = false;
      this.debrisPool.push(m);
      this.debrisGroup.add(m);
    }

    // Create zero-dependency Studio UI overlay
    this.rootEl = el('div', { className: 'vx-em-root' });
    this.topBarMount = el('div', { className: 'vx-em-topbar' });
    this.leftPanelMount = el('div', { className: 'vx-em-left-panel' });
    this.rightPanelMount = el('div', { className: 'vx-em-right-panel' });
    this.timelineDockMount = el('div', { className: 'vx-em-timeline-dock' });
    this.statusLineMount = el('div', { className: 'vx-em-bottom-status' });
    this.modalLayerMount = el('div', { className: 'vx-em-modal-layer' });

    this.rootEl.appendChild(this.topBarMount);
    this.rootEl.appendChild(this.leftPanelMount);
    this.rootEl.appendChild(this.rightPanelMount);
    this.rootEl.appendChild(this.timelineDockMount);
    this.rootEl.appendChild(this.statusLineMount);
    this.rootEl.appendChild(this.modalLayerMount);
    this.rootEl.style.display = 'none';
    container.appendChild(this.rootEl);

    this.keydownHandler = (e: KeyboardEvent) => {
      if (!this.visible) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) this.performRedo();
        else this.performUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        this.performRedo();
      } else if (e.key === ' ' && this.activeSubMode === 'animate' && !this.sandbox.active) {
        e.preventDefault();
        this.toggleAnimPlay();
      }
    };
    window.addEventListener('keydown', this.keydownHandler);

    this.rebuildEntitySceneGraph();
    this.renderAllUI();
  }

  private buildStudioFloorAndScaleGrid(): Group {
    const g = new Group();
    const floor = new Mesh(
      new PlaneGeometry(14, 14),
      new MeshLambertMaterial({ color: 0x15181e })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -0.008, 0);
    g.add(floor);

    const gridMat = new MeshBasicMaterial({ color: 0x2a2f3a, wireframe: true });
    const axisMat = new MeshBasicMaterial({ color: 0xf59e0b, wireframe: true });
    const cellBox = new BoxGeometry(1, 0.004, 1);
    for (let x = -3; x <= 3; x++) {
      for (let z = -3; z <= 3; z++) {
        const tile = new Mesh(cellBox, x === 0 && z === 0 ? axisMat : gridMat);
        tile.position.set(x, 0, z);
        g.add(tile);
      }
    }
    return g;
  }

  public setActive(show: boolean): void {
    this.setVisible(show);
  }

  public setVisible(show: boolean): void {
    this.visible = show;
    this.stageGroup.visible = show;
    this.rootEl.style.display = show ? 'block' : 'none';
    if (!show && this.sandbox.active) {
      this.stopSandbox();
    }
    if (show) {
      this.activeDragSculpt = null;
      this.activePoseDrag = null;
      this.rebuildEntitySceneGraph();
      this.renderAllUI();
    }
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public isSandboxActive(): boolean {
    return this.sandbox.active;
  }

  public getEntity(): VoxelEntityAsset {
    return this.entity;
  }

  public loadEntityPreset(kind: 'truck' | 'hero' | 'blank'): void {
    this.loadPreset(kind);
  }

  public resetToBlankEntity(name = 'New Voxel Model'): void {
    this.loadEntityAsset(
      createBlankEntityAsset(name),
      `Started fresh empty model "${name}" — Box Drag anywhere with auto-expanding bounds!`
    );
  }

  public loadEntityAsset(asset: VoxelEntityAsset, toastMessage?: string): void {
    if (this.sandbox.active) {
      this.stopSandbox();
    }
    this.entity = asset;
    this.selectedPartId = asset.parts[0]?.id || '';
    this.selectedClipId = asset.animations[0]?.id || '';
    this.activePoseIndex = 0;
    this.animFrame = 0;
    this.animPlaying = false;
    this.creatingNewClip = false;
    this.isolateSelectedPart = false;
    this.activeDragSculpt = null;
    this.activePoseDrag = null;
    this.history.clear();
    this.rebuildEntitySceneGraph();
    this.setStatus(toastMessage || `Loaded "${asset.name}" into Entity Maker.`);
    this.renderAllUI();
  }

  private getSelectedPart(): VoxelPart {
    return this.entity.parts.find((p) => p.id === this.selectedPartId) || this.entity.parts[0];
  }

  private getSelectedClip() {
    if (this.entity.animations.length === 0) return null;
    return (
      this.entity.animations.find((c) => c.id === this.selectedClipId) ||
      this.entity.animations[0]
    );
  }

  private setStatus(msg: string): void {
    this.statusMessage = msg;
    this.statusLineMount.textContent = msg;
    this.host.onStatusMessage?.(msg);
  }

  // ============================================================================
  // 3D SCENE GRAPH CONSTRUCTION & PER-PART REMESHING
  // ============================================================================

  private rebuildEntitySceneGraph(): void {
    this.partMeshes.clear();
    this.entityRootGroup.children.length = 0;
    this.onionRootGroup.children.length = 0;

    this.poseBuffer.bindEntity(this.entity);
    this.onionPoseBuffer.bindEntity(this.entity);

    // Create pivot groups for every part
    for (let i = 0; i < this.entity.parts.length; i++) {
      const part = this.entity.parts[i];
      const geom = buildVoxelPartGeometry(part);
      part.dirty = false;

      const pivotGroup = new Group();
      pivotGroup.position.set(part.offset[0], part.offset[1], part.offset[2]);
      pivotGroup.rotation.set(part.restRotation[0], part.restRotation[1], part.restRotation[2]);
      const isSelected = part.id === this.selectedPartId;
      const mesh = new Mesh(geom, isSelected ? this.selectedPartMaterial : this.voxelMaterial);
      const shouldShow = part.visible && (!this.isolateSelectedPart || isSelected);
      // Toggle mesh visibility (NOT pivotGroup) so isolating a child part keeps it visible when parent is hidden!
      pivotGroup.visible = true;
      mesh.visible = shouldShow;
      pivotGroup.add(mesh);

      const onionGroup = new Group();
      onionGroup.position.set(part.offset[0], part.offset[1], part.offset[2]);
      onionGroup.rotation.set(part.restRotation[0], part.restRotation[1], part.restRotation[2]);
      const onionMesh = new Mesh(geom, this.onionMaterial);
      onionGroup.visible = true;
      onionMesh.visible = shouldShow;
      onionGroup.add(onionMesh);

      this.partMeshes.set(part.id, {
        partId: part.id,
        pivotGroup,
        mesh,
        onionGroup,
        onionMesh,
      });
    }

    // Wire hierarchical parent-child relationships
    for (let i = 0; i < this.entity.parts.length; i++) {
      const part = this.entity.parts[i];
      const rt = this.partMeshes.get(part.id)!;
      if (part.parentId && this.partMeshes.has(part.parentId)) {
        const parentRt = this.partMeshes.get(part.parentId)!;
        parentRt.pivotGroup.add(rt.pivotGroup);
        parentRt.onionGroup.add(rt.onionGroup);
      } else {
        this.entityRootGroup.add(rt.pivotGroup);
        this.onionRootGroup.add(rt.onionGroup);
      }
    }

    this.rebuildPivotPins();
    this.applyCurrentPoses();
  }

  private refreshPartSelectionMaterials(): void {
    for (let i = 0; i < this.entity.parts.length; i++) {
      const part = this.entity.parts[i];
      const rt = this.partMeshes.get(part.id);
      if (!rt) continue;
      const isSel = part.id === this.selectedPartId;
      const shouldShow = part.visible && (!this.isolateSelectedPart || isSel);
      rt.mesh.material = isSel ? this.selectedPartMaterial : this.voxelMaterial;
      rt.pivotGroup.visible = true;
      rt.mesh.visible = shouldShow;
      rt.onionGroup.visible = true;
      rt.onionMesh.visible = shouldShow;
    }
  }

  private remeshDirtyParts(): void {
    for (let i = 0; i < this.entity.parts.length; i++) {
      const part = this.entity.parts[i];
      if (!part.dirty) continue;
      const rt = this.partMeshes.get(part.id);
      if (!rt) continue;
      const nextGeom = buildVoxelPartGeometry(part);
      rt.mesh.geometry = nextGeom;
      rt.onionMesh.geometry = nextGeom;
      part.dirty = false;
    }
  }

  private rebuildPivotPins(): void {
    this.pivotPinsGroup.children.length = 0;
    const showPins = this.activeSubMode === 'animate' && !this.sandbox.active;
    this.pivotPinsGroup.visible = showPins;
    if (!showPins) return;

    const descriptors = buildPivotPinDescriptors(this.entity, this.selectedPartId);
    const pinGeom = new SphereGeometry(0.065, 10, 8);
    const axisBoxGeom = new BoxGeometry(0.45, 0.024, 0.024);

    for (let i = 0; i < descriptors.length; i++) {
      const d = descriptors[i];
      const mat = new MeshLambertMaterial({ color: d.colorHex });
      const pin = new Mesh(pinGeom, mat);
      pin.position.set(d.position[0], d.position[1], d.position[2]);
      if (d.isSelected) pin.scale.set(1.35, 1.35, 1.35);
      this.pivotPinsGroup.add(pin);

      if (d.jointType !== 'Fixed') {
        const bar = new Mesh(axisBoxGeom, mat);
        bar.position.set(d.position[0], d.position[1], d.position[2]);
        if (d.jointAxis === 'Y') bar.rotation.z = Math.PI / 2;
        else if (d.jointAxis === 'Z') bar.rotation.y = Math.PI / 2;
        this.pivotPinsGroup.add(bar);
      }
    }
  }

  private applyCurrentPoses(): void {
    if (this.sandbox.active) {
      this.onionRootGroup.visible = false;
      this.entityRootGroup.position.set(
        this.sandbox.pos[0],
        this.sandbox.pos[1],
        this.sandbox.pos[2]
      );
      this.entityRootGroup.rotation.set(
        this.sandbox.pitch,
        this.sandbox.yaw,
        this.sandbox.roll
      );

      // If unified Animation Player behavior is actively playing a clip in sandbox, drive parts from it!
      let activeClip = this.sandbox.activeAnimClipId
        ? this.entity.animations.find((c) => c.id === this.sandbox.activeAnimClipId) || null
        : null;
      if (activeClip) {
        evaluateAnimationClipIntoPose(
          this.entity,
          activeClip,
          this.sandbox.activeAnimFrame,
          this.poseBuffer
        );
      }

      for (let i = 0; i < this.entity.parts.length; i++) {
        const part = this.entity.parts[i];
        const rt = this.partMeshes.get(part.id);
        if (!rt) continue;

        let rx = part.restRotation[0];
        let ry = part.restRotation[1];
        let rz = part.restRotation[2];
        let ox = part.offset[0];
        let oy = part.offset[1];
        let oz = part.offset[2];

        if (activeClip) {
          const base = this.poseBuffer.getPartOffset(part.id);
          if (base >= 0) {
            ox += this.poseBuffer.data[base];
            oy += this.poseBuffer.data[base + 1];
            oz += this.poseBuffer.data[base + 2];
            rx += this.poseBuffer.data[base + 3];
            ry += this.poseBuffer.data[base + 4];
            rz += this.poseBuffer.data[base + 5];
          }
        } else if (part.jointType === 'WheelAxle') {
          rx += this.sandbox.wheelSpin;
          if (part.offset[2] > 0) {
            ry += this.sandbox.steerAngle;
          }
        } else if (part.id.includes('leg_l')) {
          rx += Math.sin(this.sandbox.walkPhase) * 0.65;
        } else if (part.id.includes('leg_r')) {
          rx -= Math.sin(this.sandbox.walkPhase) * 0.65;
        } else if (part.id.includes('arm_l')) {
          rx -= Math.sin(this.sandbox.walkPhase) * 0.48;
        } else if (part.id.includes('arm_r')) {
          rx += Math.sin(this.sandbox.walkPhase) * 0.48;
        }

        rt.pivotGroup.position.set(ox, oy, oz);
        rt.pivotGroup.rotation.set(rx, ry, rz);
      }
      return;
    }

    this.entityRootGroup.position.set(0, 0, 0);
    this.entityRootGroup.rotation.set(0, 0, 0);
    this.onionRootGroup.position.set(0, 0, 0);
    this.onionRootGroup.rotation.set(0, 0, 0);

    const clip = this.activeSubMode === 'animate' ? this.getSelectedClip() : null;
    if (clip) {
      evaluateAnimationClipIntoPose(this.entity, clip, this.animFrame, this.poseBuffer);
    } else {
      this.poseBuffer.clear();
    }

    // Show Onion Skin of the exact previous Pose Card while posing (paused) in Animate mode!
    const onionFrame =
      this.activeSubMode === 'animate' && this.onionSkinEnabled && !this.animPlaying
        ? getOnionSkinFrameTime(clip, this.activePoseIndex)
        : null;
    this.onionRootGroup.visible = onionFrame !== null;
    if (onionFrame !== null && clip) {
      evaluateAnimationClipIntoPose(this.entity, clip, onionFrame, this.onionPoseBuffer);
    }

    for (let i = 0; i < this.entity.parts.length; i++) {
      const part = this.entity.parts[i];
      const rt = this.partMeshes.get(part.id);
      if (!rt) continue;
      const base = this.poseBuffer.getPartOffset(part.id);
      const px = base >= 0 ? this.poseBuffer.data[base] : 0;
      const py = base >= 0 ? this.poseBuffer.data[base + 1] : 0;
      const pz = base >= 0 ? this.poseBuffer.data[base + 2] : 0;
      const rx = base >= 0 ? this.poseBuffer.data[base + 3] : 0;
      const ry = base >= 0 ? this.poseBuffer.data[base + 4] : 0;
      const rz = base >= 0 ? this.poseBuffer.data[base + 5] : 0;

      rt.pivotGroup.position.set(part.offset[0] + px, part.offset[1] + py, part.offset[2] + pz);
      rt.pivotGroup.rotation.set(
        part.restRotation[0] + rx,
        part.restRotation[1] + ry,
        part.restRotation[2] + rz
      );

      if (onionFrame !== null) {
        const ob = this.onionPoseBuffer.getPartOffset(part.id);
        rt.onionGroup.position.set(
          part.offset[0] + (ob >= 0 ? this.onionPoseBuffer.data[ob] : 0),
          part.offset[1] + (ob >= 0 ? this.onionPoseBuffer.data[ob + 1] : 0),
          part.offset[2] + (ob >= 0 ? this.onionPoseBuffer.data[ob + 2] : 0)
        );
        rt.onionGroup.rotation.set(
          part.restRotation[0] + (ob >= 0 ? this.onionPoseBuffer.data[ob + 3] : 0),
          part.restRotation[1] + (ob >= 0 ? this.onionPoseBuffer.data[ob + 4] : 0),
          part.restRotation[2] + (ob >= 0 ? this.onionPoseBuffer.data[ob + 5] : 0)
        );
      }
    }
  }

  // ============================================================================
  // PER-FRAME TICK (ANIMATION PLAYBACK + LIVE PHYSICS SANDBOX)
  // ============================================================================

  public tick(dt: number): void {
    if (!this.visible) return;

    if (this.sandbox.active) {
      const keys = this.host.getKeysDown();
      const input: SandboxInputState = {
        forward:
          (keys.has('w') || keys.has('arrowup') ? 1 : 0) -
          (keys.has('s') || keys.has('arrowdown') ? 1 : 0),
        turn:
          (keys.has('d') || keys.has('arrowright') ? 1 : 0) -
          (keys.has('a') || keys.has('arrowleft') ? 1 : 0),
        jumpOrBoost: keys.has(' ') || keys.has('space'),
      };
      this.sandbox.step(this.entity, dt, input);
      this.remeshDirtyParts();
      this.applyCurrentPoses();

      const buoy = this.entity.behaviors.find((b) => b.enabled && b.type === 'buoyancy_float');
      this.waterPlaneMesh.visible = !!buoy;
      if (buoy) {
        this.waterPlaneMesh.position.y = Number(buoy.params.waterlineY ?? 0.5);
      }

      for (let i = 0; i < this.debrisPool.length; i++) {
        const mesh = this.debrisPool[i];
        if (i < this.sandbox.debris.length) {
          const d = this.sandbox.debris[i];
          mesh.visible = true;
          mesh.position.set(d.x, d.y, d.z);
          mesh.rotation.set(d.rx, d.ry, 0);
          mesh.scale.set(d.size, d.size, d.size);
          (mesh.material as MeshLambertMaterial).color = new Color(d.colorHex);
        } else {
          mesh.visible = false;
        }
      }
      return;
    }

    this.waterPlaneMesh.visible = false;
    for (let i = 0; i < this.debrisPool.length; i++) {
      this.debrisPool[i].visible = false;
    }

    if (this.activeSubMode === 'animate' && this.animPlaying) {
      const clip = this.getSelectedClip();
      if (clip) {
        this.animFrame += dt * clip.fps;
        const total = Math.max(1, clip.totalFrames);
        if (this.animFrame >= total) {
          if (clip.loop) {
            this.animFrame = this.animFrame % total;
          } else {
            this.animFrame = total;
            this.animPlaying = false;
            this.renderTimelineDock();
          }
        }
        this.applyCurrentPoses();
        // Highlight whichever pose card we are currently passing through
        const kfs = clip.keyframes;
        let nearestIdx = 0;
        for (let i = 0; i < kfs.length; i++) {
          if (kfs[i].frame <= this.animFrame) nearestIdx = i;
        }
        if (nearestIdx !== this.activePoseIndex) {
          this.activePoseIndex = nearestIdx;
          const cards = this.timelineDockMount.querySelectorAll('.vx-em-pose-card');
          cards.forEach((c, idx) => {
            c.classList.toggle('playing-here', idx === nearestIdx);
          });
        }
      }
    }
  }

  // ============================================================================
  // 3D VIEWPORT POINTER DRAG (BOX DRAG, LINE DRAG, PAINT STROKE, 3D POSE DRAG)
  // ============================================================================

  private computeRay(clientX: number, clientY: number): { origin: Vector3; dir: Vector3 } {
    const ray = this.host.computeCameraRay(clientX, clientY);
    return { origin: ray.origin, dir: ray.direction };
  }

  private hideGhosts(): void {
    for (let i = 0; i < this.ghostPool.length; i++) {
      this.ghostPool[i].visible = false;
    }
  }

  private targetCellForTool(hit: PartVoxelRaycastHit, tool: EntitySculptToolId): [number, number, number] {
    if (tool === 'paint' || tool === 'bucket' || tool === 'eraser' || tool === 'extrude') {
      return hit.voxel;
    }
    return hit.isBaseplate ? hit.voxel : hit.adjacent;
  }

  private renderGhostCellsFromArray(
    cells: Array<{ centerX: number; centerY: number; centerZ: number; scale: number; isMirror: boolean }>,
    primaryMat: MeshBasicMaterial
  ): void {
    this.hideGhosts();
    for (let i = 0; i < cells.length && i < this.ghostPool.length; i++) {
      const c = cells[i];
      const wire = this.ghostPool[i];
      wire.visible = true;
      wire.position.set(c.centerX, c.centerY, c.centerZ);
      wire.scale.set(c.scale * 1.03, c.scale * 1.03, c.scale * 1.03);
      wire.material = c.isMirror ? this.ghostMirrorMat : primaryMat;
    }
  }

  /**
   * Called by VoxlWorkbench on pointerdown in Entity Maker mode.
   * Returns `true` when the gesture is consumed (Box Drag, Line Drag, Paint Drag, or 3D Limb Pose Drag).
   * Returns `false` when clicking empty sky or right-clicking so camera orbit stays effortless!
   */
  public handleViewportPointerDown(e: PointerEvent): boolean {
    if (!this.visible || this.sandbox.active) return false;
    const allowShiftDepth = this.activeSubMode === 'animate' && this.poseDragMode === 'move';
    if (e.button !== 0 || e.altKey || (e.shiftKey && !allowShiftDepth)) return false;

    const { origin, dir } = this.computeRay(e.clientX, e.clientY);

    // 1. ANIMATE MODE: Click any limb/part directly in 3D and drag to pose it over the Onion Skin!
    if (this.activeSubMode === 'animate') {
      const hitAny = this.isolateSelectedPart
        ? raycastActiveVoxelPart(this.entity, this.getSelectedPart(), origin, dir)
        : raycastAllEntityParts(this.entity, origin, dir);
      if (!hitAny || hitAny.isBaseplate) return false;

      if (hitAny.partId !== this.selectedPartId) {
        this.selectedPartId = hitAny.partId;
        this.refreshPartSelectionMaterials();
        this.rebuildPivotPins();
        this.renderRightPanel();
      }
      this.animPlaying = false;
      const clip = this.getSelectedClip();
      if (!clip) return true;
      const kf = clip.keyframes[this.activePoseIndex];
      const existing = kf?.parts[hitAny.partId] || { rot: [0, 0, 0], pos: [0, 0, 0] };
      const basis = this.computeCameraBasisAt(e.clientX, e.clientY);
      this.activePoseDrag = {
        partId: hitAny.partId,
        startX: e.clientX,
        startY: e.clientY,
        baseRot: [existing.rot[0], existing.rot[1], existing.rot[2]],
        basePos: [existing.pos[0], existing.pos[1], existing.pos[2]],
        camRight: basis.right,
        camUp: basis.up,
        camForward: basis.forward,
        depthDrag: e.shiftKey && this.poseDragMode === 'move',
      };
      this.renderTimelineDock();
      return true;
    }

    // 2. BUILD MODE: Check active part first, or allow clicking another part in 3D to switch!
    if (this.activeSubMode !== 'sculpt') return false;
    const part = this.getSelectedPart();
    const hitActive = raycastActiveVoxelPart(this.entity, part, origin, dir);

    // If not isolated and user clicked solidly on a *different* part, switch selection to that part!
    if (!this.isolateSelectedPart && (!hitActive || hitActive.isBaseplate)) {
      const hitOther = raycastAllEntityParts(this.entity, origin, dir);
      if (hitOther && hitOther.partId !== part.id) {
        this.selectedPartId = hitOther.partId;
        this.refreshPartSelectionMaterials();
        this.renderRightPanel();
        const nextPart = this.getSelectedPart();
        this.setStatus(`Selected "${nextPart.name}" — drag to sculpt or paint directly on it.`);
        return true;
      }
    }

    if (!hitActive) return false;
    this.hoveredHit = hitActive;

    // Box Drag & Line Drag: start live drag preview on pointerdown, commit volume/line on pointerup
    if (this.activeTool === 'box' || this.activeTool === 'line') {
      const startCell = this.targetCellForTool(hitActive, this.activeTool);
      this.activeDragSculpt = {
        tool: this.activeTool,
        partId: part.id,
        startCell,
        currentCell: [...startCell] as [number, number, number],
        beforeSnapshot: clonePartSnapshot(part),
        paintedAny: false,
      };
      const cells = computeDragPreviewCells(
        this.entity,
        part,
        this.activeTool,
        startCell,
        startCell,
        this.symmetry
      );
      this.renderGhostCellsFromArray(cells, this.ghostPrimaryMat);
      return true;
    }

    // Paint Color & Eraser: continuous brush drag!
    if (this.activeTool === 'paint' || this.activeTool === 'eraser') {
      if (hitActive.isBaseplate) return false;
      const beforeSnapshot = clonePartSnapshot(part);
      this.activeDragSculpt = {
        tool: this.activeTool,
        partId: part.id,
        startCell: hitActive.voxel,
        currentCell: hitActive.voxel,
        beforeSnapshot,
        paintedAny: false,
      };
      const changed =
        this.activeTool === 'paint'
          ? this.sculptEngine.applyPaintVoxel(
              part,
              hitActive.voxel[0],
              hitActive.voxel[1],
              hitActive.voxel[2],
              this.activeMaterialId,
              this.symmetry
            )
          : this.sculptEngine.applySingleVoxel(
              part,
              hitActive.voxel[0],
              hitActive.voxel[1],
              hitActive.voxel[2],
              0,
              this.symmetry
            );
      if (changed > 0) {
        this.activeDragSculpt.paintedAny = true;
        this.remeshDirtyParts();
      }
      return true;
    }

    // Single Block & Fill Region execute cleanly on click release (or immediately here!)
    if (this.activeTool === 'pencil') {
      const cell = this.targetCellForTool(hitActive, 'pencil');
      const count = this.sculptEngine.applySingleVoxel(
        part,
        cell[0],
        cell[1],
        cell[2],
        this.activeMaterialId,
        this.symmetry,
        this.history
      );
      if (count > 0) {
        this.remeshDirtyParts();
        this.setStatus(`Placed ${count} block${count > 1 ? 's' : ''} on ${part.name}.`);
        this.renderRightPanel();
      }
      return true;
    }

    if (this.activeTool === 'bucket') {
      if (hitActive.isBaseplate) return false;
      const count = this.sculptEngine.applyBucketFill(
        part,
        hitActive.voxel[0],
        hitActive.voxel[1],
        hitActive.voxel[2],
        this.activeMaterialId,
        this.symmetry,
        this.history
      );
      if (count > 0) {
        this.remeshDirtyParts();
        this.setStatus(`Painted ${count} connected blocks with ${getEntityMaterial(this.activeMaterialId).name}.`);
        this.renderRightPanel();
      }
      return true;
    }

    return false;
  }

  public handleViewportPointerMove(e: PointerEvent): void {
    if (!this.visible || this.sandbox.active) {
      this.hideGhosts();
      return;
    }

    // 1. Live Camera-Aligned 3D Limb Pose Drag in Animate mode (never inverted!)
    if (this.activePoseDrag && this.activeSubMode === 'animate') {
      const clip = this.getSelectedClip();
      const part = this.entity.parts.find((p) => p.id === this.activePoseDrag!.partId);
      if (clip && part) {
        const dx = e.clientX - this.activePoseDrag.startX;
        const dy = e.clientY - this.activePoseDrag.startY;
        if (this.poseDragMode === 'move') {
          const depthActive = this.activePoseDrag.depthDrag || e.shiftKey;
          const nextPos = computeCameraAlignedPositionDrag(
            this.activePoseDrag.basePos,
            dx,
            dy,
            this.activePoseDrag.camRight,
            this.activePoseDrag.camUp,
            0.008,
            depthActive,
            this.activePoseDrag.camForward
          );
          setFlipbookFramePartTransform(clip, this.activePoseIndex, part.id, {
            rot: this.activePoseDrag.baseRot,
            pos: nextPos,
          });
          this.animFrame = clip.keyframes[this.activePoseIndex]?.frame ?? 0;
          this.applyCurrentPoses();
          this.statusLineMount.textContent = `Moving "${part.name}" on Frame ${this.activePoseIndex + 1} (${nextPos[0].toFixed(2)}m, ${nextPos[1].toFixed(2)}m, ${nextPos[2].toFixed(2)}m)${depthActive ? ' [Depth]' : ''} — release to save.`;
        } else {
          const nextRot = computeCameraAlignedPoseDrag(
            part,
            this.activePoseDrag.baseRot,
            dx,
            dy,
            this.activePoseDrag.camRight,
            this.activePoseDrag.camUp
          );
          setFlipbookFramePartTransform(clip, this.activePoseIndex, part.id, {
            rot: nextRot,
            pos: this.activePoseDrag.basePos,
          });
          this.animFrame = clip.keyframes[this.activePoseIndex]?.frame ?? 0;
          this.applyCurrentPoses();
          const degX = Math.round((nextRot[0] * 180) / Math.PI);
          const degY = Math.round((nextRot[1] * 180) / Math.PI);
          const degZ = Math.round((nextRot[2] * 180) / Math.PI);
          this.statusLineMount.textContent = `Posing "${part.name}" on Frame ${this.activePoseIndex + 1} (${degX}°, ${degY}°, ${degZ}°) — release to save.`;
        }
      }
      return;
    }

    if (this.activeSubMode !== 'sculpt') {
      this.hideGhosts();
      return;
    }

    const part = this.getSelectedPart();
    const { origin, dir } = this.computeRay(e.clientX, e.clientY);
    const hit = raycastActiveVoxelPart(this.entity, part, origin, dir);
    this.hoveredHit = hit;

    // 2. Active Box Drag / Line Drag / Paint Drag / Eraser Drag
    if (this.activeDragSculpt && this.activeDragSculpt.partId === part.id) {
      if (this.activeDragSculpt.tool === 'box' || this.activeDragSculpt.tool === 'line') {
        if (hit) {
          this.activeDragSculpt.currentCell = this.targetCellForTool(hit, this.activeDragSculpt.tool);
        }
        const cells = computeDragPreviewCells(
          this.entity,
          part,
          this.activeDragSculpt.tool,
          this.activeDragSculpt.startCell,
          this.activeDragSculpt.currentCell,
          this.symmetry
        );
        this.renderGhostCellsFromArray(cells, this.ghostPrimaryMat);
        const [sx, sy, sz] = this.activeDragSculpt.startCell;
        const [ex, ey, ez] = this.activeDragSculpt.currentCell;
        const dx = Math.abs(ex - sx) + 1;
        const dy = Math.abs(ey - sy) + 1;
        const dz = Math.abs(ez - sz) + 1;
        this.statusLineMount.textContent =
          this.activeDragSculpt.tool === 'box'
            ? `Box Drag: ${dx} × ${dy} × ${dz} blocks — release mouse to fill.`
            : `Line Drag: (${sx},${sy},${sz}) -> (${ex},${ey},${ez}) — release mouse to place.`;
        return;
      }

      if (hit && !hit.isBaseplate) {
        const changed =
          this.activeDragSculpt.tool === 'paint'
            ? this.sculptEngine.applyPaintVoxel(
                part,
                hit.voxel[0],
                hit.voxel[1],
                hit.voxel[2],
                this.activeMaterialId,
                this.symmetry
              )
            : this.sculptEngine.applySingleVoxel(
                part,
                hit.voxel[0],
                hit.voxel[1],
                hit.voxel[2],
                0,
                this.symmetry
              );
        if (changed > 0) {
          this.activeDragSculpt.paintedAny = true;
          this.remeshDirtyParts();
        }
      }
      return;
    }

    // 3. Hover Ghost Preview
    if (!hit) {
      this.hideGhosts();
      return;
    }

    const cells = computeSculptGhostCursors(
      this.entity,
      part,
      hit,
      this.activeTool,
      this.activeTool === 'eraser' || this.activeTool === 'paint',
      this.symmetry
    );
    const mat =
      this.activeTool === 'eraser'
        ? this.ghostEraseMat
        : this.activeTool === 'paint' || this.activeTool === 'bucket'
          ? this.ghostPaintMat
          : this.ghostPrimaryMat;
    this.renderGhostCellsFromArray(cells, mat);
  }

  public handleViewportPointerUp(_e: PointerEvent): void {
    if (this.activePoseDrag) {
      const part = this.entity.parts.find((p) => p.id === this.activePoseDrag!.partId);
      this.activePoseDrag = null;
      this.renderTimelineDock();
      if (part) {
        this.setStatus(
          `Saved "${part.name}" pose on Frame ${this.activePoseIndex + 1} — click "+ Add Frame" for next pose!`
        );
      }
      return;
    }

    if (!this.activeDragSculpt) return;
    const drag = this.activeDragSculpt;
    this.activeDragSculpt = null;
    const part = this.entity.parts.find((p) => p.id === drag.partId);
    if (!part) return;

    if (drag.tool === 'box') {
      const count = this.sculptEngine.applyBoxFill(
        part,
        drag.startCell,
        drag.currentCell,
        this.activeMaterialId,
        this.symmetry,
        this.history
      );
      if (count > 0) {
        this.remeshDirtyParts();
        this.setStatus(`Box Drag filled ${count} blocks on ${part.name}.`);
        this.renderRightPanel();
      }
    } else if (drag.tool === 'line') {
      const count = this.sculptEngine.applyVoxelLine(
        part,
        drag.startCell,
        drag.currentCell,
        this.activeMaterialId,
        this.symmetry,
        this.history
      );
      if (count > 0) {
        this.remeshDirtyParts();
        this.setStatus(`Line Drag placed ${count} blocks on ${part.name}.`);
        this.renderRightPanel();
      }
    } else if (drag.tool === 'paint' || drag.tool === 'eraser') {
      if (drag.paintedAny) {
        this.history.record(
          drag.tool === 'paint' ? 'Paint Stroke' : 'Erase Stroke',
          part,
          drag.beforeSnapshot
        );
        this.setStatus(
          drag.tool === 'paint'
            ? `Painted blocks on ${part.name} with ${getEntityMaterial(this.activeMaterialId).name}.`
            : `Erased blocks on ${part.name}.`
        );
        this.renderRightPanel();
      }
    }
    this.hideGhosts();
  }

  /** Legacy click handler kept for compatibility when clicking outside drag path */
  public handleViewportClick(e: PointerEvent): void {
    if (!this.visible || this.sandbox.active) return;
    if (e.button === 2 && this.activeSubMode === 'sculpt') {
      const part = this.getSelectedPart();
      const { origin, dir } = this.computeRay(e.clientX, e.clientY);
      const hit = raycastActiveVoxelPart(this.entity, part, origin, dir);
      if (hit && !hit.isBaseplate) {
        const count = this.sculptEngine.applySingleVoxel(
          part,
          hit.voxel[0],
          hit.voxel[1],
          hit.voxel[2],
          0,
          this.symmetry,
          this.history
        );
        if (count > 0) {
          this.remeshDirtyParts();
          this.renderRightPanel();
        }
      }
    }
  }

  private performUndo(): void {
    const label = this.history.undo(this.entity);
    if (label) {
      this.remeshDirtyParts();
      this.setStatus(`Undo: ${label}`);
      this.renderLeftPanel();
      this.renderRightPanel();
    }
  }

  private performRedo(): void {
    const label = this.history.redo(this.entity);
    if (label) {
      this.remeshDirtyParts();
      this.setStatus(`Redo: ${label}`);
      this.renderLeftPanel();
      this.renderRightPanel();
    }
  }

  // ============================================================================
  // PRESET & PART OPERATIONS
  // ============================================================================

  private loadPreset(kind: 'truck' | 'hero' | 'blank'): void {
    if (this.sandbox.active) this.stopSandbox();
    if (kind === 'blank') {
      this.entity = createBlankEntityAsset(`Custom Model ${Math.floor(Math.random() * 90 + 10)}`);
      this.selectedPartId = this.entity.parts[0].id;
      this.selectedClipId = this.entity.animations[0]?.id || '';
      this.activePoseIndex = 0;
      this.animFrame = 0;
      this.animPlaying = false;
      this.isolateSelectedPart = false;
      this.history.clear();
      this.rebuildEntitySceneGraph();
      this.setStatus('Created blank starter model — Box Drag, add limbs, or Paint colors!');
      this.renderAllUI();
      return;
    }

    this.entity = kind === 'truck' ? createTrophyTruckEntity() : createVoxelHeroEntity();
    this.selectedPartId = this.entity.parts[0].id;
    this.selectedClipId = this.entity.animations[0]?.id || '';
    this.activePoseIndex = 0;
    this.animFrame = 0;
    this.animPlaying = false;
    this.isolateSelectedPart = false;
    this.history.clear();
    this.rebuildEntitySceneGraph();
    this.setStatus(
      kind === 'truck'
        ? 'Loaded 4x4 Trophy Truck preset.'
        : 'Loaded Articulated Voxel Hero preset.'
    );
    this.renderAllUI();
  }

  private computeCameraBasisAt(
    clientX: number,
    clientY: number
  ): {
    right: [number, number, number];
    up: [number, number, number];
    forward: [number, number, number];
  } {
    const rC = this.computeRay(clientX, clientY);
    const rR = this.computeRay(clientX + 24, clientY);
    const rU = this.computeRay(clientX, clientY - 24);
    const dist = 2.0;
    const pcx = rC.origin.x + rC.dir.x * dist;
    const pcy = rC.origin.y + rC.dir.y * dist;
    const pcz = rC.origin.z + rC.dir.z * dist;

    let rx = rR.origin.x + rR.dir.x * dist - pcx;
    let ry = rR.origin.y + rR.dir.y * dist - pcy;
    let rz = rR.origin.z + rR.dir.z * dist - pcz;
    const rLen = Math.hypot(rx, ry, rz);
    if (rLen > 1e-5) {
      rx /= rLen;
      ry /= rLen;
      rz /= rLen;
    } else {
      rx = 1;
      ry = 0;
      rz = 0;
    }

    let ux = rU.origin.x + rU.dir.x * dist - pcx;
    let uy = rU.origin.y + rU.dir.y * dist - pcy;
    let uz = rU.origin.z + rU.dir.z * dist - pcz;
    const uLen = Math.hypot(ux, uy, uz);
    if (uLen > 1e-5) {
      ux /= uLen;
      uy /= uLen;
      uz /= uLen;
    } else {
      ux = 0;
      uy = 1;
      uz = 0;
    }

    let fx = rC.dir.x;
    let fy = rC.dir.y;
    let fz = rC.dir.z;
    const fLen = Math.hypot(fx, fy, fz);
    if (fLen > 1e-5) {
      fx /= fLen;
      fy /= fLen;
      fz /= fLen;
    } else {
      fx = 0;
      fy = 0;
      fz = -1;
    }

    return {
      right: [rx, ry, rz],
      up: [ux, uy, uz],
      forward: [fx, fy, fz],
    };
  }

  private addQuickPart(preset: EntityQuickPartPreset): void {
    const newPart = createQuickPresetPart(this.entity, preset);
    this.entity.parts.push(newPart);
    this.selectedPartId = newPart.id;
    this.creatingNewPart = false;
    this.rebuildEntitySceneGraph();
    this.setStatus(`Added "${newPart.name}" — ready to sculpt, paint, or pose!`);
    this.renderAllUI();
  }

  private addCustomPart(): void {
    const newPart = createCustomVoxelPart(this.entity, {
      name: this.newPartDraftName.trim() || `Part ${this.entity.parts.length + 1}`,
      parentId: this.newPartDraftParentId || this.selectedPartId || this.entity.parts[0]?.id || null,
      shape: this.newPartDraftShape,
      placement: this.newPartDraftPlacement,
      materialId: this.activeMaterialId,
    });
    this.entity.parts.push(newPart);
    this.selectedPartId = newPart.id;
    this.creatingNewPart = false;
    this.newPartDraftName = '';
    this.rebuildEntitySceneGraph();
    this.setStatus(`Created custom part "${newPart.name}" — sculpt with Box Drag or pose in Animate!`);
    this.renderAllUI();
  }

  private duplicateCurrentPart(mirrorX: boolean): void {
    const copy = duplicateVoxelPart(this.entity, this.selectedPartId, mirrorX);
    if (!copy) return;
    this.entity.parts.push(copy);
    this.selectedPartId = copy.id;
    this.rebuildEntitySceneGraph();
    this.setStatus(
      mirrorX
        ? `Created mirrored copy "${copy.name}" on the opposite side.`
        : `Duplicated part as "${copy.name}".`
    );
    this.renderAllUI();
  }

  private isDescendantPart(candidateParentId: string, partId: string): boolean {
    let curr: VoxelPart | undefined = this.entity.parts.find((p) => p.id === candidateParentId);
    let guard = 0;
    while (curr && guard < 24) {
      if (curr.id === partId) return true;
      curr = curr.parentId ? this.entity.parts.find((p) => p.id === curr!.parentId) : undefined;
      guard++;
    }
    return false;
  }

  private deleteSelectedPart(partIdToDelete?: string): void {
    const targetId = partIdToDelete || this.selectedPartId;
    const part = this.entity.parts.find((p) => p.id === targetId);
    if (!part || !part.parentId) {
      this.setStatus('Cannot delete the main root Body part.');
      return;
    }
    const toRemove = new Set<string>([part.id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const p of this.entity.parts) {
        if (p.parentId && toRemove.has(p.parentId) && !toRemove.has(p.id)) {
          toRemove.add(p.id);
          grew = true;
        }
      }
    }
    this.entity.parts = this.entity.parts.filter((p) => !toRemove.has(p.id));
    if (toRemove.has(this.selectedPartId)) {
      this.selectedPartId = this.entity.parts[0].id;
    }
    this.rebuildEntitySceneGraph();
    this.setStatus(`Removed "${part.name}".`);
    this.renderAllUI();
  }

  private toggleAnimPlay(): void {
    const clip = this.getSelectedClip();
    if (!clip) return;
    if (clip.keyframes.length < 2) {
      this.setStatus('Click "+ Add Frame" and move a limb first so there are at least 2 poses to tween!');
      return;
    }
    this.animPlaying = !this.animPlaying;
    if (!this.animPlaying) {
      // Snap cleanly back onto active pose card so onion skin appears
      this.animFrame = clip.keyframes[this.activePoseIndex]?.frame ?? 0;
      this.applyCurrentPoses();
    }
    this.renderTimelineDock();
  }

  private startSandbox(): void {
    this.activeSubMode = 'sandbox';
    this.animPlaying = false;
    this.hideGhosts();
    this.sandbox.start(this.entity);
    this.rebuildPivotPins();
    this.setStatus(
      'LIVE TEST: Drive/Walk with W/A/S/D, Jump/Boost with Space. Animation Player plays automatically!'
    );
    this.renderAllUI();
  }

  private stopSandbox(): void {
    this.sandbox.stopAndRestore(this.entity);
    this.remeshDirtyParts();
    this.applyCurrentPoses();
    this.rebuildPivotPins();
    this.setStatus('Reset & restored all voxels cleanly back to Edit Mode.');
    this.renderAllUI();
  }

  private throwGrenade(): void {
    if (!this.sandbox.active) {
      this.startSandbox();
    }
    const report = this.sandbox.throwTestGrenade(this.entity);
    this.remeshDirtyParts();
    this.setStatus(
      `BLAST: Carved ${report.carvedVoxels} blocks & detached ${report.detachedIslandVoxels} floating pieces!`
    );
    this.renderRightPanel();
  }

  // ============================================================================
  // UI RENDERERS (ZERO EMOJIS, ZERO PILL CLUTTER, INDUSTRIAL DARK STUDIO)
  // ============================================================================

  private renderAllUI(): void {
    this.renderTopBar();
    this.renderLeftPanel();
    this.renderRightPanel();
    this.renderTimelineDock();
    this.statusLineMount.textContent = this.statusMessage;
    this.renderModals();
  }

  private renderTopBar(): void {
    this.topBarMount.replaceChildren();

    const presetRow = el('div', { className: 'vx-em-bar-group' }, [
      el('span', { className: 'vx-em-brand-tag' }, 'ENTITY MAKER'),
      el('input', {
        type: 'text',
        className: 'vx-em-name-input',
        value: this.entity.name,
        title: 'Rename your custom voxel model',
        onInput: (e: Event) => {
          this.entity.name = (e.target as HTMLInputElement).value;
        },
      }),
      el(
        'button',
        {
          type: 'button',
          className: 'vx-em-btn vx-em-btn-new',
          title: 'Start a fresh blank voxel model',
          onClick: () => this.loadPreset('blank'),
        },
        '+ New'
      ),
      el(
        'button',
        {
          type: 'button',
          className: `vx-em-btn ${this.entity.id === 'voxel_hero_mk1' ? 'active' : ''}`,
          onClick: () => this.loadPreset('hero'),
        },
        'Hero'
      ),
      el(
        'button',
        {
          type: 'button',
          className: `vx-em-btn ${this.entity.id === 'trophy_truck_4x4' ? 'active' : ''}`,
          onClick: () => this.loadPreset('truck'),
        },
        'Truck'
      ),
    ]);

    const modeTabs = el('div', { className: 'vx-em-mode-tabs' }, [
      el(
        'button',
        {
          type: 'button',
          className: `vx-em-tab ${this.activeSubMode === 'sculpt' ? 'active' : ''}`,
          onClick: () => {
            if (this.sandbox.active) this.stopSandbox();
            this.activeSubMode = 'sculpt';
            this.animPlaying = false;
            this.refreshPartSelectionMaterials();
            this.rebuildPivotPins();
            this.applyCurrentPoses();
            this.renderAllUI();
          },
        },
        '1. BUILD & PAINT'
      ),
      el(
        'button',
        {
          type: 'button',
          className: `vx-em-tab ${this.activeSubMode === 'animate' ? 'active' : ''}`,
          onClick: () => {
            if (this.sandbox.active) this.stopSandbox();
            this.activeSubMode = 'animate';
            this.hideGhosts();
            this.refreshPartSelectionMaterials();
            this.rebuildPivotPins();
            const clip = this.getSelectedClip();
            if (clip) {
              this.activePoseIndex = Math.max(0, Math.min(clip.keyframes.length - 1, this.activePoseIndex));
              this.animFrame = clip.keyframes[this.activePoseIndex]?.frame ?? 0;
            }
            this.applyCurrentPoses();
            this.setStatus(
              'Flipbook Animator: Drag any limb in 3D in front of the Onion Skin, then click "+ Add Frame"!'
            );
            this.renderAllUI();
          },
        },
        '2. ANIMATE'
      ),
      el(
        'button',
        {
          type: 'button',
          className: `vx-em-tab ${this.activeSubMode === 'sandbox' ? 'active' : ''}`,
          onClick: () => {
            this.activeSubMode = 'sandbox';
            this.animPlaying = false;
            this.hideGhosts();
            this.refreshPartSelectionMaterials();
            this.rebuildPivotPins();
            this.applyCurrentPoses();
            this.renderAllUI();
          },
        },
        '3. BEHAVIORS & TEST'
      ),
    ]);

    const actions = el('div', { className: 'vx-em-bar-group' }, [
      ...(this.host.onEntitySyncedToWorld
        ? [
            el(
              'button',
              {
                type: 'button',
                className: 'vx-em-btn amber',
                title: 'Bake model + animations and spawn in the 3D World',
                onClick: () => {
                  if (this.sandbox.active) this.stopSandbox();
                  this.host.onEntitySyncedToWorld?.(this.entity, 'spawn_new');
                },
              },
              'Spawn in World'
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'vx-em-btn',
                title: `Replace "${this.host.getSelectedWorldEntityName?.() || 'Selected Entity'}" mesh with this model`,
                onClick: () => {
                  if (this.sandbox.active) this.stopSandbox();
                  this.host.onEntitySyncedToWorld?.(this.entity, 'apply_selected');
                },
              },
              'Apply to Selected'
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'vx-em-btn',
                title: 'Save into Project Asset Library',
                onClick: () => {
                  if (this.sandbox.active) this.stopSandbox();
                  this.host.onEntitySyncedToWorld?.(this.entity, 'save');
                },
              },
              'Save'
            ),
          ]
        : []),
      el(
        'button',
        {
          type: 'button',
          className: 'vx-em-btn',
          onClick: () => {
            this.exportModalOpen = true;
            this.renderModals();
          },
        },
        'JSON'
      ),
    ]);

    this.topBarMount.appendChild(presetRow);
    this.topBarMount.appendChild(modeTabs);
    this.topBarMount.appendChild(actions);
  }

  private renderLeftPanel(): void {
    this.leftPanelMount.replaceChildren();
    this.leftPanelMount.classList.toggle('pinned', this.leftPinned);

    // 1. SIMPLIFIED BUILD & PAINT TOOLS
    const tools: Array<{ id: EntitySculptToolId; label: string; hint: string }> = [
      { id: 'box', label: 'Box Drag', hint: 'Click & drag to stretch a 3D box' },
      { id: 'line', label: 'Line Drag', hint: 'Click & drag to draw a 3D voxel line' },
      { id: 'pencil', label: 'Single Block', hint: 'Click to place 1 block' },
      { id: 'paint', label: 'Paint Color', hint: 'Click/drag to recolor solid blocks only' },
      { id: 'bucket', label: 'Fill Region', hint: 'Recolor all connected matching blocks' },
      { id: 'eraser', label: 'Eraser', hint: 'Click/drag to remove blocks' },
    ];

    const toolGrid = el(
      'div',
      { className: 'vx-em-tool-grid' },
      tools.map((t) =>
        el(
          'button',
          {
            type: 'button',
            className: `vx-em-tool-btn ${this.activeTool === t.id ? 'active' : ''}`,
            title: t.hint,
            onClick: () => {
              this.activeTool = t.id;
              this.activeDragSculpt = null;
              if (this.activeSubMode !== 'sculpt') {
                if (this.sandbox.active) this.stopSandbox();
                this.activeSubMode = 'sculpt';
                this.refreshPartSelectionMaterials();
                this.rebuildPivotPins();
                this.renderTopBar();
                this.renderTimelineDock();
              }
              this.setStatus(`${t.label}: ${t.hint}`);
              this.renderLeftPanel();
            },
          },
          t.label
        )
      )
    );

    // 2. MIRROR SYMMETRY + UNDO/REDO
    const symRow = el('div', { className: 'vx-em-sym-row' }, [
      ...(['x', 'y', 'z'] as const).map((axis) =>
        el(
          'button',
          {
            type: 'button',
            className: `vx-em-sym-btn ${this.symmetry[axis] ? 'active' : ''}`,
            title: `Mirror edits across ${axis.toUpperCase()} axis`,
            onClick: () => {
              this.symmetry[axis] = !this.symmetry[axis];
              this.renderLeftPanel();
            },
          },
          `Mirror ${axis.toUpperCase()}`
        )
      ),
    ]);

    const undoRow = el('div', { className: 'vx-em-undo-row' }, [
      el(
        'button',
        {
          type: 'button',
          className: 'vx-em-mini-btn',
          disabled: !this.history.canUndo(),
          onClick: () => this.performUndo(),
        },
        `Undo (${this.history.getUndoCount()})`
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'vx-em-mini-btn',
          disabled: !this.history.canRedo(),
          onClick: () => this.performRedo(),
        },
        `Redo (${this.history.getRedoCount()})`
      ),
    ]);

    // 3. 32-COLOR CHARACTER & MATERIAL PALETTE
    const activeMat = getEntityMaterial(this.activeMaterialId);
    const activeSwatchPreview = el('div', { className: 'vx-em-active-color-row' }, [
      el('span', {
        className: 'vx-em-active-color-chip',
        style: { backgroundColor: activeMat.hex },
      }),
      el('span', { className: 'vx-em-active-color-name' }, activeMat.name),
      el('span', { className: 'vx-em-active-color-hex' }, activeMat.hex.toUpperCase()),
    ]);

    const matGrid = el(
      'div',
      { className: 'vx-em-mat-grid vx-em-mat-grid-32' },
      ENTITY_VOXEL_PALETTE.map((m) =>
        el('button', {
          type: 'button',
          className: `vx-em-mat-swatch ${this.activeMaterialId === m.id ? 'active' : ''}`,
          title: `${m.name} (${m.hex})`,
          style: { backgroundColor: m.hex },
          onClick: () => {
            this.activeMaterialId = m.id;
            // If user clicks a color while on Eraser, auto-switch to Paint Color for convenience!
            if (this.activeTool === 'eraser') {
              this.activeTool = 'paint';
            }
            this.setStatus(`Color: ${m.name} — ready with ${this.activeTool === 'paint' ? 'Paint Color' : this.activeTool}.`);
            this.renderLeftPanel();
          },
        })
      )
    );

    // 4. VOXEL SIZE + COMPACT MODEL STATS
    const scales: Array<{ val: VoxelGridScale; label: string }> = [
      { val: 0.1, label: 'Fine' },
      { val: 0.25, label: 'Medium' },
      { val: 1.0, label: 'Large' },
    ];
    const scaleRow = el(
      'div',
      { className: 'vx-em-sym-row' },
      scales.map((sc) =>
        el(
          'button',
          {
            type: 'button',
            className: `vx-em-sym-btn ${this.entity.gridScale === sc.val ? 'active' : ''}`,
            onClick: () => {
              this.entity.gridScale = sc.val;
              for (const p of this.entity.parts) {
                p.voxelScale = sc.val;
                p.dirty = true;
              }
              this.remeshDirtyParts();
              this.renderLeftPanel();
            },
          },
          sc.label
        )
      )
    );

    const stats = computeEntityStats(this.entity);
    const statsFooter = el('div', { className: 'vx-em-stats-line' }, [
      el('span', {}, `${stats.totalVoxels} blocks`),
      el('span', {}, `${stats.partCount} parts`),
      el('span', {}, `${this.entity.animations.length} anims`),
    ]);

    const activeToolShort = this.activeTool.slice(0, 3).toUpperCase();
    const leftRail = el('div', { className: 'vx-em-panel-rail', ariaHidden: 'true' }, [
      el('span', { className: 'vx-em-rail-chip active', title: `Active Tool: ${this.activeTool}` }, activeToolShort),
      el('span', {
        className: 'vx-em-rail-swatch',
        style: { backgroundColor: activeMat.hex },
        title: `Active Color: ${activeMat.name}`,
      }),
      el('span', { className: 'vx-em-rail-chip', title: 'Sculpt & Paint Tools (Hover to expand)' }, 'BLD'),
      el('span', { className: 'vx-em-rail-chip', title: 'Color Palette & Grid Scale (Hover to expand)' }, 'CLR'),
    ]);

    const leftExpanded = el('div', { className: 'vx-em-panel-expanded' }, [
      el('div', { className: 'vx-em-panel-pin-bar' }, [
        el('span', { className: 'vx-em-section-head' }, 'SCULPT & PALETTE'),
        el(
          'button',
          {
            type: 'button',
            className: `vx-em-mini-btn ${this.leftPinned ? 'amber' : ''}`,
            title: 'Pin Sculpt Toolbar Open',
            onClick: () => {
              this.leftPinned = !this.leftPinned;
              this.renderLeftPanel();
            },
          },
          this.leftPinned ? 'PINNED' : 'PIN'
        ),
      ]),
      el('div', { className: 'vx-em-section' }, [
        el('div', { className: 'vx-em-section-head' }, 'BUILD & PAINT TOOLS'),
        toolGrid,
        symRow,
        undoRow,
      ]),
      el('div', { className: 'vx-em-section' }, [
        el('div', { className: 'vx-em-section-head' }, 'COLOR PALETTE (32)'),
        activeSwatchPreview,
        matGrid,
      ]),
      el('div', { className: 'vx-em-section' }, [
        el('div', { className: 'vx-em-section-head' }, 'BLOCK SIZE'),
        scaleRow,
        statsFooter,
      ]),
    ]);

    this.leftPanelMount.appendChild(leftRail);
    this.leftPanelMount.appendChild(leftExpanded);
  }

  private renderRightPanel(): void {
    this.rightPanelMount.replaceChildren();
    this.rightPanelMount.classList.toggle('pinned', this.rightPinned);

    const rightRail = el('div', { className: 'vx-em-panel-rail', ariaHidden: 'true' }, [
      el(
        'span',
        { className: 'vx-em-rail-chip active', title: `${this.entity.parts.length} Body Parts (Hover to expand)` },
        this.activeSubMode === 'sandbox' ? 'SBX' : `P:${this.entity.parts.length}`
      ),
      el(
        'span',
        { className: 'vx-em-rail-chip', title: 'Inspector & Properties (Hover to expand)' },
        this.activeSubMode === 'sandbox' ? `B:${this.entity.behaviors.length}` : 'INS'
      ),
    ]);

    const rightExpanded = el('div', { className: 'vx-em-panel-expanded vx-em-right-scroll' }, [
      el('div', { className: 'vx-em-panel-pin-bar' }, [
        el(
          'span',
          { className: 'vx-em-section-head' },
          this.activeSubMode === 'sandbox' ? 'SANDBOX & BEHAVIORS' : 'PARTS & INSPECTOR'
        ),
        el(
          'button',
          {
            type: 'button',
            className: `vx-em-mini-btn ${this.rightPinned ? 'amber' : ''}`,
            title: 'Pin Inspector Open',
            onClick: () => {
              this.rightPinned = !this.rightPinned;
              this.renderRightPanel();
            },
          },
          this.rightPinned ? 'PINNED' : 'PIN'
        ),
      ]),
    ]);

    this.rightPanelMount.appendChild(rightRail);
    this.rightPanelMount.appendChild(rightExpanded);

    if (this.activeSubMode === 'sandbox') {
      this.renderBehaviorsAndSandboxPanel(rightExpanded);
      return;
    }

    const selected = this.getSelectedPart();

    // 1. CLEAN VISUAL BODY PARTS GRID (Replaces messy indented Part Tree!)
    const quickPresets: Array<{ preset: EntityQuickPartPreset; label: string }> = [
      { preset: 'head', label: '+ Head' },
      { preset: 'arm_l', label: '+ Arm L' },
      { preset: 'arm_r', label: '+ Arm R' },
      { preset: 'leg_l', label: '+ Leg L' },
      { preset: 'leg_r', label: '+ Leg R' },
      { preset: 'wheel', label: '+ Wheel' },
      { preset: 'prop', label: '+ Prop' },
    ];

    const presetBar = el(
      'div',
      { className: 'vx-em-quick-part-bar' },
      quickPresets.map((item) =>
        el(
          'button',
          {
            type: 'button',
            className: 'vx-em-quick-part-btn',
            onClick: () => this.addQuickPart(item.preset),
          },
          item.label
        )
      )
    );

    const partsGrid = el(
      'div',
      { className: 'vx-em-part-card-grid' },
      this.entity.parts.map((part) => {
        const isSel = part.id === selected.id;
        const voxCount = countPartVoxels(part);
        const iconWrap = el('span', { className: 'vx-em-part-card-icon' });
        iconWrap.innerHTML = partRoleIconSvg(part);

        return el(
          'div',
          {
            className: `vx-em-part-card ${isSel ? 'active' : ''} ${!part.visible ? 'dimmed' : ''}`,
            onClick: () => {
              this.selectedPartId = part.id;
              this.refreshPartSelectionMaterials();
              this.rebuildPivotPins();
              this.renderRightPanel();
              if (this.activeSubMode === 'animate') {
                this.renderTimelineDock();
              }
            },
          },
          [
            el('div', { className: 'vx-em-part-card-top' }, [
              el('div', { className: 'vx-em-part-card-title-wrap' }, [
                iconWrap,
                el('span', { className: 'vx-em-part-card-name' }, part.name),
              ]),
              el('div', { className: 'vx-em-part-card-actions' }, [
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'vx-em-icon-btn',
                    title: part.visible ? 'Hide part' : 'Show part',
                    onClick: (e: Event) => {
                      e.stopPropagation();
                      part.visible = !part.visible;
                      this.refreshPartSelectionMaterials();
                      this.renderRightPanel();
                    },
                  },
                  part.visible ? 'On' : 'Off'
                ),
                ...(part.parentId
                  ? [
                      el(
                        'button',
                        {
                          type: 'button',
                          className: 'vx-em-icon-btn danger',
                          title: `Remove ${part.name}`,
                          onClick: (e: Event) => {
                            e.stopPropagation();
                            this.deleteSelectedPart(part.id);
                          },
                        },
                        '×'
                      ),
                    ]
                  : []),
              ]),
            ]),
            el('div', { className: 'vx-em-part-card-meta' }, [
              el('span', {}, `${voxCount} vox`),
              el('span', {}, part.parentId ? part.jointType : 'Main Root'),
            ]),
          ]
        );
      })
    );

    const isolateToggle = el(
      'button',
      {
        type: 'button',
        className: `vx-em-mini-btn ${this.isolateSelectedPart ? 'amber' : ''}`,
        title: 'Hide all other parts so you can focus on this part alone',
        onClick: () => {
          this.isolateSelectedPart = !this.isolateSelectedPart;
          this.refreshPartSelectionMaterials();
          this.setStatus(
            this.isolateSelectedPart
              ? `Isolated "${selected.name}" — click "Isolate: ON" again to show all parts.`
              : 'Showing all body parts.'
          );
          this.renderRightPanel();
        },
      },
      this.isolateSelectedPart ? 'Isolate: ON' : 'Isolate Part'
    );

    const newPartToggle = el(
      'button',
      {
        type: 'button',
        className: `vx-em-mini-btn ${this.creatingNewPart ? '' : 'amber'}`,
        title: 'Create any custom body part (Tail, Wing, Sword, Ear, Turret...)',
        onClick: () => {
          this.creatingNewPart = !this.creatingNewPart;
          if (this.creatingNewPart && !this.newPartDraftParentId) {
            this.newPartDraftParentId = selected.id;
          }
          this.renderRightPanel();
        },
      },
      this.creatingNewPart ? 'Close' : '+ New Part'
    );

    let newPartDrawer: HTMLElement | null = null;
    if (this.creatingNewPart) {
      const customNameInput = el('input', {
        type: 'text',
        className: 'vx-em-select',
        placeholder: 'e.g. Tail, Wing L, Sword, Ear...',
        value: this.newPartDraftName,
        onInput: (e: Event) => {
          this.newPartDraftName = (e.target as HTMLInputElement).value;
        },
        onKeydown: (e: KeyboardEvent) => {
          if (e.key === 'Enter') this.addCustomPart();
        },
      });

      const parentSelect = el(
        'select',
        {
          className: 'vx-em-select',
          onChange: (e: Event) => {
            this.newPartDraftParentId = (e.target as HTMLSelectElement).value;
          },
        },
        this.entity.parts.map((p) =>
          el(
            'option',
            { value: p.id, selected: (this.newPartDraftParentId || selected.id) === p.id },
            p.name
          )
        )
      );

      const shapeSelect = el(
        'select',
        {
          className: 'vx-em-select',
          onChange: (e: Event) => {
            this.newPartDraftShape = (e.target as HTMLSelectElement).value as EntityCustomPartShape;
          },
        },
        (
          [
            ['cube', 'Cube Block'],
            ['limb', 'Limb / Tail Bar'],
            ['plate', 'Flat Wing / Plate'],
            ['blade', 'Blade / Tool'],
            ['empty', 'Small Starter Seed'],
          ] as Array<[EntityCustomPartShape, string]>
        ).map(([val, lbl]) => el('option', { value: val, selected: this.newPartDraftShape === val }, lbl))
      );

      const placeSelect = el(
        'select',
        {
          className: 'vx-em-select',
          onChange: (e: Event) => {
            this.newPartDraftPlacement = (e.target as HTMLSelectElement)
              .value as EntityCustomPartPlacement;
          },
        },
        (
          [
            ['back', 'Back (Tail / Cape)'],
            ['top', 'Top (Hat / Horns)'],
            ['right', 'Right Side'],
            ['left', 'Left Side'],
            ['front', 'Front'],
            ['bottom', 'Bottom'],
          ] as Array<[EntityCustomPartPlacement, string]>
        ).map(([val, lbl]) =>
          el('option', { value: val, selected: this.newPartDraftPlacement === val }, lbl)
        )
      );

      newPartDrawer = el('div', { className: 'vx-em-new-part-form' }, [
        el('div', { className: 'vx-em-subhead' }, 'CREATE CUSTOM BODY PART'),
        el('label', { className: 'vx-em-field' }, [el('span', {}, 'Part Name'), customNameInput]),
        el('div', { className: 'vx-em-new-part-grid' }, [
          el('label', { className: 'vx-em-field' }, [el('span', {}, 'Attach To'), parentSelect]),
          el('label', { className: 'vx-em-field' }, [el('span', {}, 'Shape'), shapeSelect]),
        ]),
        el('label', { className: 'vx-em-field' }, [el('span', {}, 'Place On Side'), placeSelect]),
        el('div', { className: 'vx-em-part-action-row' }, [
          el(
            'button',
            {
              type: 'button',
              className: 'vx-em-btn amber',
              onClick: () => this.addCustomPart(),
            },
            'Create Part'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'vx-em-btn',
              onClick: () => {
                this.creatingNewPart = false;
                this.renderRightPanel();
              },
            },
            'Cancel'
          ),
        ]),
      ]);
    }

    rightExpanded.appendChild(
      el('div', { className: 'vx-em-section' }, [
        el('div', { className: 'vx-em-section-head-row' }, [
          el('span', { className: 'vx-em-section-head' }, 'BODY PARTS'),
          el('div', { className: 'vx-em-bar-group' }, [newPartToggle, isolateToggle]),
        ]),
        el(
          'div',
          { className: 'vx-em-helper-hint' },
          'Click a card or click directly in 3D. Use "+ New Part" to create any custom limb or prop.'
        ),
        newPartDrawer,
        partsGrid,
        el('div', { className: 'vx-em-subhead' }, 'QUICK PRESETS'),
        presetBar,
      ])
    );

    // 2. SELECTED PART INSPECTOR (Simple Name, Duplicate/Mirror, Attach To + Collapsible Advanced Pivot/Joint)
    const nameInput = el('input', {
      type: 'text',
      className: 'vx-em-select',
      value: selected.name,
      onInput: (e: Event) => {
        selected.name = (e.target as HTMLInputElement).value;
        this.renderRightPanel();
      },
    });

    const dupActionsRow = el('div', { className: 'vx-em-part-action-row' }, [
      el(
        'button',
        {
          type: 'button',
          className: 'vx-em-btn',
          title: 'Clone this body part with all its sculpted blocks',
          onClick: () => this.duplicateCurrentPart(false),
        },
        'Duplicate Part'
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'vx-em-btn',
          title: 'Create a left/right mirrored copy on the opposite side',
          onClick: () => this.duplicateCurrentPart(true),
        },
        'Mirror Copy L/R'
      ),
    ]);

    const attachParentRow = selected.parentId
      ? el('label', { className: 'vx-em-field' }, [
          el('span', {}, 'Attach To Part'),
          el(
            'select',
            {
              className: 'vx-em-select',
              onChange: (e: Event) => {
                const nextParentId = (e.target as HTMLSelectElement).value;
                if (nextParentId && !this.isDescendantPart(nextParentId, selected.id)) {
                  selected.parentId = nextParentId;
                  this.rebuildEntitySceneGraph();
                  this.renderRightPanel();
                }
              },
            },
            this.entity.parts
              .filter((p) => p.id !== selected.id && !this.isDescendantPart(p.id, selected.id))
              .map((p) => el('option', { value: p.id, selected: selected.parentId === p.id }, p.name))
          ),
        ])
      : null;

    const quickNudgeRow = el('div', { className: 'vx-em-xyz-inputs' }, [
      ...(['X', 'Y', 'Z'] as const).map((axis, idx) =>
        el('label', { className: 'vx-em-axis-field' }, [
          el('span', {}, axis),
          el('input', {
            type: 'number',
            step: 0.05,
            className: 'vx-em-num',
            value: Number(selected.offset[idx].toFixed(2)),
            onChange: (e: Event) => {
              selected.offset[idx] = Number((e.target as HTMLInputElement).value) || 0;
              this.rebuildEntitySceneGraph();
            },
          }),
        ])
      ),
    ]);

    const advToggleBtn = el(
      'button',
      {
        type: 'button',
        className: 'vx-em-mini-btn',
        onClick: () => {
          this.showAdvancedJoints = !this.showAdvancedJoints;
          this.renderRightPanel();
        },
      },
      this.showAdvancedJoints ? 'Hide Pivot & Joint' : 'Pivot & Joint Settings'
    );

    const selectedChildren: Array<Node | null> = [
      el('div', { className: 'vx-em-section-head-row' }, [
        el('span', { className: 'vx-em-section-head' }, `SELECTED: ${selected.name.toUpperCase()}`),
        advToggleBtn,
      ]),
      el('label', { className: 'vx-em-field' }, [el('span', {}, 'Part Name'), nameInput]),
      dupActionsRow,
      attachParentRow,
      el('div', { className: 'vx-em-field' }, [el('span', {}, 'Position Offset (m)'), quickNudgeRow]),
    ];

    if (this.showAdvancedJoints) {
      const jointSelect = el(
        'select',
        {
          className: 'vx-em-select',
          onChange: (e: Event) => {
            selected.jointType = (e.target as HTMLSelectElement).value as JointType;
            this.rebuildPivotPins();
            this.renderRightPanel();
          },
        },
        (['Fixed', 'Hinge', 'BallPivot', 'WheelAxle', 'Slider'] as JointType[]).map((jt) =>
          el('option', { value: jt, selected: selected.jointType === jt }, jt)
        )
      );

      const axisRow = el(
        'div',
        { className: 'vx-em-seg-3' },
        (['X', 'Y', 'Z'] as JointAxis[]).map((ax) =>
          el(
            'button',
            {
              type: 'button',
              className: `vx-em-sym-btn ${selected.jointAxis === ax ? 'active' : ''}`,
              onClick: () => {
                selected.jointAxis = ax;
                this.rebuildPivotPins();
                this.renderRightPanel();
              },
            },
            `Axis ${ax}`
          )
        )
      );

      const pivotRow = el('div', { className: 'vx-em-xyz-inputs' }, [
        ...([0, 1, 2] as const).map((idx) =>
          el('input', {
            type: 'number',
            step: 0.5,
            className: 'vx-em-num',
            value: Number(selected.pivot[idx].toFixed(1)),
            onChange: (e: Event) => {
              selected.pivot[idx] = Number((e.target as HTMLInputElement).value) || 0;
              selected.dirty = true;
              this.remeshDirtyParts();
              this.rebuildPivotPins();
            },
          })
        ),
      ]);

      selectedChildren.push(
        el('label', { className: 'vx-em-field' }, [el('span', {}, 'Joint Type'), jointSelect]),
        el('div', { className: 'vx-em-field' }, [el('span', {}, 'Joint Axis'), axisRow]),
        el('div', { className: 'vx-em-field' }, [el('span', {}, 'Pivot Point (voxels)'), pivotRow])
      );
    }

    rightExpanded.appendChild(el('div', { className: 'vx-em-section' }, selectedChildren));
  }

  private renderBehaviorsAndSandboxPanel(targetMount: HTMLElement): void {
    const sandboxControls = el('div', { className: 'vx-em-sandbox-actions' }, [
      el(
        'button',
        {
          type: 'button',
          className: `vx-em-btn-primary ${this.sandbox.active ? 'stop' : ''}`,
          onClick: () => {
            if (this.sandbox.active) this.stopSandbox();
            else this.startSandbox();
          },
        },
        this.sandbox.active ? 'Reset & Edit' : 'Drop & Test Physics'
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'vx-em-btn-danger',
          onClick: () => this.throwGrenade(),
        },
        'Throw Grenade'
      ),
    ]);

    const behCards = this.entity.behaviors.map((beh) => {
      const def = ENTITY_BEHAVIOR_CATALOG[beh.type];
      const paramNodes = def.params.map((p) => {
        if (p.kind === 'clip') {
          const currentClipId = String(beh.params[p.key] || this.entity.animations[0]?.id || '');
          const clipSelect = el(
            'select',
            {
              className: 'vx-em-select',
              onChange: (e: Event) => {
                beh.params[p.key] = (e.target as HTMLSelectElement).value;
                this.setStatus(`Animation Player set to "${(e.target as HTMLSelectElement).selectedOptions[0]?.textContent || ''}".`);
              },
            },
            this.entity.animations.length > 0
              ? this.entity.animations.map((c) =>
                  el('option', { value: c.id, selected: c.id === currentClipId }, `${c.name} (${c.keyframes.length} poses)`)
                )
              : [el('option', { value: '' }, 'No animations yet (add in Animate tab)')]
          );
          return el('label', { className: 'vx-em-field' }, [el('span', {}, p.label), clipSelect]);
        }

        if (p.kind === 'select' && p.options) {
          const currentVal = String(beh.params[p.key] ?? p.defaultValue);
          const sel = el(
            'select',
            {
              className: 'vx-em-select',
              onChange: (e: Event) => {
                beh.params[p.key] = (e.target as HTMLSelectElement).value;
              },
            },
            p.options.map((opt) =>
              el('option', { value: opt.value, selected: opt.value === currentVal }, opt.label)
            )
          );
          return el('label', { className: 'vx-em-field' }, [el('span', {}, p.label), sel]);
        }

        if (p.kind === 'boolean') {
          return el('label', { className: 'vx-em-param-bool' }, [
            el('span', {}, p.label),
            el('input', {
              type: 'checkbox',
              checked: Boolean(beh.params[p.key]),
              onChange: (e: Event) => {
                beh.params[p.key] = (e.target as HTMLInputElement).checked;
              },
            }),
          ]);
        }

        const val = Number(beh.params[p.key] ?? p.defaultValue);
        const valSpan = el('span', { className: 'vx-em-mono-val' }, `${val}${p.unit || ''}`);
        return el('div', { className: 'vx-em-param-slider' }, [
          el('div', { className: 'vx-em-param-top' }, [el('span', {}, p.label), valSpan]),
          el('input', {
            type: 'range',
            min: p.min ?? 0,
            max: p.max ?? 100,
            step: p.step ?? 1,
            value: val,
            onInput: (e: Event) => {
              const nv = Number((e.target as HTMLInputElement).value);
              beh.params[p.key] = nv;
              valSpan.textContent = `${nv}${p.unit || ''}`;
            },
          }),
        ]);
      });

      return el('div', { className: 'vx-em-beh-card' }, [
        el('div', { className: 'vx-em-beh-head' }, [
          el('div', {}, [
            el('span', { className: 'vx-em-beh-badge', style: { color: def.accentHex } }, def.badge),
            el('strong', {}, def.title),
          ]),
          el(
            'button',
            {
              type: 'button',
              className: 'vx-em-icon-btn danger',
              title: 'Remove behavior',
              onClick: () => {
                this.entity.behaviors = this.entity.behaviors.filter((b) => b.id !== beh.id);
                this.renderRightPanel();
              },
            },
            '×'
          ),
        ]),
        el('div', { className: 'vx-em-beh-params' }, paramNodes),
      ]);
    });

    targetMount.appendChild(
      el('div', { className: 'vx-em-section' }, [
        el('div', { className: 'vx-em-section-head' }, 'LIVE SANDBOX TEST'),
        sandboxControls,
        el(
          'div',
          { className: 'vx-em-sandbox-hint' },
          this.sandbox.active
            ? `Running · HP ${Math.round(this.sandbox.health)}/${this.sandbox.maxHealth} · W/A/S/D Move · Space Jump`
            : 'Attach Animation Player or Physics behaviors below, then click Drop & Test Physics.'
        ),
      ])
    );

    targetMount.appendChild(
      el('div', { className: 'vx-em-section' }, [
        el('div', { className: 'vx-em-section-head-row' }, [
          el('span', { className: 'vx-em-section-head' }, `BEHAVIORS (${this.entity.behaviors.length})`),
          el(
            'button',
            {
              type: 'button',
              className: 'vx-em-mini-btn amber',
              onClick: () => {
                this.behaviorModalOpen = true;
                this.renderModals();
              },
            },
            '+ Add Behavior'
          ),
        ]),
        behCards.length > 0
          ? el('div', { className: 'vx-em-beh-list' }, behCards)
          : el(
              'div',
              { className: 'vx-em-helper-hint' },
              'No behaviors yet. Click "+ Add Behavior" to add Animation Player, Character Controller, or 4x4 Suspension.'
            ),
      ])
    );
  }

  // ============================================================================
  // 2D-STYLE FLIPBOOK ONION-SKIN ANIMATOR DOCK
  // ============================================================================

  private renderTimelineDock(): void {
    this.timelineDockMount.replaceChildren();
    const showDock = this.activeSubMode === 'animate' && !this.sandbox.active;
    this.timelineDockMount.style.display = showDock ? 'flex' : 'none';
    this.timelineDockMount.classList.toggle('pinned', this.timelinePinned);
    if (!showDock) return;

    const clip = this.getSelectedClip();
    const part = this.getSelectedPart();

    const tlBar = el('div', { className: 'vx-em-tl-summary-bar' }, [
      el('div', { className: 'vx-em-bar-group' }, [
        el('span', { className: 'vx-em-tl-title' }, 'ANIMATOR TIMELINE'),
        el(
          'span',
          { className: 'vx-em-axis-hint' },
          clip ? `${clip.name} (${clip.keyframes.length} poses) · Hover to expand` : 'Hover to expand'
        ),
      ]),
      el(
        'button',
        {
          type: 'button',
          className: `vx-em-mini-btn ${this.timelinePinned ? 'amber' : ''}`,
          title: 'Pin Animator Timeline Open',
          onClick: () => {
            this.timelinePinned = !this.timelinePinned;
            this.renderTimelineDock();
          },
        },
        this.timelinePinned ? 'PINNED' : 'PIN'
      ),
    ]);
    this.timelineDockMount.appendChild(tlBar);

    const tlBody = el('div', { className: 'vx-em-tl-expanded' });
    this.timelineDockMount.appendChild(tlBody);

    // ROW 1: Animation Clip Switcher + Inline "+ New Animation" + Playback & Onion Skin Controls
    const clipTabs = this.entity.animations.map((c) =>
      el(
        'button',
        {
          type: 'button',
          className: `vx-em-clip-tab ${clip && c.id === clip.id ? 'active' : ''}`,
          onClick: () => {
            this.selectedClipId = c.id;
            this.activePoseIndex = 0;
            this.animFrame = c.keyframes[0]?.frame ?? 0;
            this.animPlaying = false;
            this.applyCurrentPoses();
            this.renderTimelineDock();
          },
        },
        c.name
      )
    );

    let newClipControl: HTMLElement;
    if (this.creatingNewClip) {
      const nameInput = el('input', {
        type: 'text',
        className: 'vx-em-inline-input',
        placeholder: 'e.g. Wave, Attack, Dance',
        value: '',
      }) as HTMLInputElement;
      const commitCreate = () => {
        const created = createNewAnimationClip(nameInput.value || `Anim ${this.entity.animations.length + 1}`, this.entity);
        this.entity.animations.push(created);
        this.selectedClipId = created.id;
        this.activePoseIndex = 0;
        this.animFrame = 0;
        this.animPlaying = false;
        this.creatingNewClip = false;
        this.applyCurrentPoses();
        this.setStatus(
          `Created "${created.name}" animation — pose your character and click "+ Add Frame"!`
        );
        this.renderTimelineDock();
        this.renderLeftPanel();
      };
      nameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') commitCreate();
        if (e.key === 'Escape') {
          this.creatingNewClip = false;
          this.renderTimelineDock();
        }
      });
      setTimeout(() => nameInput.focus(), 0);
      newClipControl = el('div', { className: 'vx-em-inline-create' }, [
        nameInput,
        el('button', { type: 'button', className: 'vx-em-mini-btn amber', onClick: commitCreate }, 'Create'),
        el(
          'button',
          {
            type: 'button',
            className: 'vx-em-mini-btn',
            onClick: () => {
              this.creatingNewClip = false;
              this.renderTimelineDock();
            },
          },
          'Cancel'
        ),
      ]);
    } else {
      newClipControl = el(
        'button',
        {
          type: 'button',
          className: 'vx-em-mini-btn amber',
          onClick: () => {
            this.creatingNewClip = true;
            this.renderTimelineDock();
          },
        },
        '+ New Animation'
      );
    }

    const headRow = el('div', { className: 'vx-em-tl-head' }, [
      el('div', { className: 'vx-em-bar-group vx-em-clip-strip' }, [
        el('span', { className: 'vx-em-tl-title' }, 'ANIMATIONS'),
        ...clipTabs,
        newClipControl,
        ...(clip && this.entity.animations.length > 1
          ? [
              el(
                'button',
                {
                  type: 'button',
                  className: 'vx-em-icon-btn danger',
                  title: `Delete "${clip.name}" animation`,
                  onClick: () => {
                    this.entity.animations = this.entity.animations.filter((c) => c.id !== clip.id);
                    this.selectedClipId = this.entity.animations[0]?.id || '';
                    this.activePoseIndex = 0;
                    this.animFrame = 0;
                    this.animPlaying = false;
                    this.applyCurrentPoses();
                    this.renderTimelineDock();
                    this.renderLeftPanel();
                  },
                },
                '×'
              ),
            ]
          : []),
      ]),
      el('div', { className: 'vx-em-bar-group' }, [
        el(
          'button',
          {
            type: 'button',
            className: `vx-em-mini-btn ${this.animPlaying ? 'amber' : ''}`,
            onClick: () => this.toggleAnimPlay(),
          },
          this.animPlaying ? 'Pause' : 'Play'
        ),
        el(
          'button',
          {
            type: 'button',
            className: `vx-em-mini-btn ${this.onionSkinEnabled ? 'amber' : ''}`,
            title: 'Show translucent cyan ghost of the previous frame behind your character',
            onClick: () => {
              this.onionSkinEnabled = !this.onionSkinEnabled;
              this.applyCurrentPoses();
              this.renderTimelineDock();
            },
          },
          this.onionSkinEnabled ? 'Onion Skin: ON' : 'Onion Skin: OFF'
        ),
        ...(clip
          ? [
              el(
                'button',
                {
                  type: 'button',
                  className: `vx-em-mini-btn ${clip.transition !== 'stepped' ? 'amber' : ''}`,
                  title: 'Toggle Smooth Auto-Tween vs Stop-Motion Stepped frames',
                  onClick: () => {
                    clip.transition = clip.transition === 'stepped' ? 'smooth' : 'stepped';
                    this.applyCurrentPoses();
                    this.renderTimelineDock();
                  },
                },
                clip.transition === 'stepped' ? 'Stepped' : 'Smooth Tween'
              ),
              el(
                'button',
                {
                  type: 'button',
                  className: `vx-em-mini-btn ${clip.loop ? 'amber' : ''}`,
                  onClick: () => {
                    clip.loop = !clip.loop;
                    rebalanceFlipbookClip(clip);
                    this.applyCurrentPoses();
                    this.renderTimelineDock();
                  },
                },
                clip.loop ? 'Loop: ON' : 'Loop: OFF'
              ),
              el('label', { className: 'vx-em-speed-label' }, [
                el('span', {}, `Speed`),
                el('input', {
                  type: 'range',
                  min: 6,
                  max: 36,
                  step: 2,
                  value: clip.fps,
                  className: 'vx-em-speed-range',
                  onInput: (e: Event) => {
                    clip.fps = Number((e.target as HTMLInputElement).value);
                  },
                }),
              ]),
            ]
          : []),
      ]),
    ]);

    tlBody.appendChild(headRow);

    if (!clip) {
      tlBody.appendChild(
        el(
          'div',
          { className: 'vx-em-helper-hint' },
          'Click "+ New Animation" to create your first flipbook animation.'
        )
      );
      return;
    }

    // ROW 2: FLIPBOOK POSE FILMSTRIP ([Start] -> [Frame 2] -> [Frame 3] -> [+ Add Frame])
    this.activePoseIndex = Math.max(0, Math.min(clip.keyframes.length - 1, this.activePoseIndex));

    const poseCards: HTMLElement[] = [];
    for (let i = 0; i < clip.keyframes.length; i++) {
      const kf = clip.keyframes[i];
      const isSelected = i === this.activePoseIndex;
      const posedCount = Object.keys(kf.parts).length;

      poseCards.push(
        el(
          'button',
          {
            type: 'button',
            className: `vx-em-pose-card ${isSelected ? 'active' : ''}`,
            onClick: () => {
              this.animPlaying = false;
              this.activePoseIndex = i;
              this.animFrame = kf.frame;
              this.applyCurrentPoses();
              this.renderTimelineDock();
            },
          },
          [
            el('span', { className: 'vx-em-pose-num' }, i === 0 ? 'Frame 1 (Start)' : `Frame ${i + 1}`),
            el('span', { className: 'vx-em-pose-sub' }, `${posedCount} posed`),
          ]
        )
      );

      if (i < clip.keyframes.length - 1) {
        poseCards.push(el('span', { className: 'vx-em-pose-arrow' }, '→'));
      }
    }

    // "+ Add Frame" card right at the end of the flipbook strip!
    poseCards.push(
      el(
        'button',
        {
          type: 'button',
          className: 'vx-em-pose-add-btn',
          title: 'Capture a new frame cloned from current pose so you can move limbs over the Onion Skin',
          onClick: () => {
            this.animPlaying = false;
            const newIdx = addFlipbookPoseFrame(clip, this.activePoseIndex);
            this.activePoseIndex = newIdx;
            this.animFrame = clip.keyframes[newIdx].frame;
            this.applyCurrentPoses();
            this.setStatus(
              `Added Frame ${newIdx + 1} — drag limbs in 3D right in front of the blue Onion Skin!`
            );
            this.renderTimelineDock();
          },
        },
        '+ Add Frame'
      )
    );

    const frameActions = el('div', { className: 'vx-em-bar-group' }, [
      el(
        'button',
        {
          type: 'button',
          className: 'vx-em-mini-btn',
          title: 'Duplicate selected frame',
          onClick: () => {
            this.animPlaying = false;
            const nextIdx = duplicateFlipbookPoseFrame(clip, this.activePoseIndex);
            this.activePoseIndex = nextIdx;
            this.animFrame = clip.keyframes[nextIdx].frame;
            this.applyCurrentPoses();
            this.renderTimelineDock();
          },
        },
        'Duplicate'
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'vx-em-mini-btn',
          title: 'Swap Left/Right limb poses for opposite walk/run step',
          onClick: () => {
            this.animPlaying = false;
            mirrorFlipbookPoseFrame(clip, this.entity, this.activePoseIndex);
            this.applyCurrentPoses();
            this.setStatus(`Mirrored Left <-> Right limb poses on Frame ${this.activePoseIndex + 1}.`);
            this.renderTimelineDock();
          },
        },
        'Mirror L/R'
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'vx-em-mini-btn',
          disabled: clip.keyframes.length <= 1,
          onClick: () => {
            this.animPlaying = false;
            const nextIdx = deleteFlipbookPoseFrame(clip, this.activePoseIndex);
            this.activePoseIndex = nextIdx;
            this.animFrame = clip.keyframes[nextIdx]?.frame ?? 0;
            this.applyCurrentPoses();
            this.renderTimelineDock();
          },
        },
        'Delete Frame'
      ),
    ]);

    const filmstripRow = el('div', { className: 'vx-em-filmstrip-row' }, [
      el('div', { className: 'vx-em-filmstrip' }, poseCards),
      frameActions,
    ]);

    // ROW 3: UNLIMITED 6-AXIS POSE CONTROLS (Rot X/Y/Z + Move X/Y/Z — ZERO LIMITS!)
    const activeKf = clip.keyframes[this.activePoseIndex];
    const currentPartPose = activeKf?.parts[part.id] || { rot: [0, 0, 0], pos: [0, 0, 0] };
    const degX = Math.round((currentPartPose.rot[0] * 180) / Math.PI);
    const degY = Math.round((currentPartPose.rot[1] * 180) / Math.PI);
    const degZ = Math.round((currentPartPose.rot[2] * 180) / Math.PI);
    const posX = Number(currentPartPose.pos[0].toFixed(2));
    const posY = Number(currentPartPose.pos[1].toFixed(2));
    const posZ = Number(currentPartPose.pos[2].toFixed(2));

    type SixAxisKey = 'rx' | 'ry' | 'rz' | 'px' | 'py' | 'pz';
    const updatePartPoseAxis = (axis: SixAxisKey, value: number) => {
      if (!Number.isFinite(value)) return;
      this.animPlaying = false;
      const cur = activeKf.parts[part.id] || { rot: [0, 0, 0], pos: [0, 0, 0] };
      const rot: [number, number, number] = [cur.rot[0], cur.rot[1], cur.rot[2]];
      const pos: [number, number, number] = [cur.pos[0], cur.pos[1], cur.pos[2]];
      if (axis === 'rx') rot[0] = (value * Math.PI) / 180;
      else if (axis === 'ry') rot[1] = (value * Math.PI) / 180;
      else if (axis === 'rz') rot[2] = (value * Math.PI) / 180;
      else if (axis === 'px') pos[0] = value;
      else if (axis === 'py') pos[1] = value;
      else pos[2] = value;

      setFlipbookFramePartTransform(clip, this.activePoseIndex, part.id, { rot, pos });
      this.animFrame = activeKf.frame;
      this.applyCurrentPoses();
    };

    const makeUnlimitedAxisChip = (
      label: string,
      axis: SixAxisKey,
      initialVal: number,
      nudgeStep: number,
      unit: '°' | 'm',
      accentClass: string
    ) => {
      const inputEl = el('input', {
        type: 'number',
        step: unit === '°' ? 1 : 0.05,
        className: 'vx-em-axis-input',
        value: unit === '°' ? Math.round(initialVal) : Number(initialVal.toFixed(2)),
        'aria-label': `${part.name} ${label}`,
        onInput: (e: Event) => {
          const v = Number((e.target as HTMLInputElement).value);
          if (Number.isFinite(v)) updatePartPoseAxis(axis, v);
        },
      }) as HTMLInputElement;

      const applyNudge = (delta: number) => {
        const curNum = Number(inputEl.value) || 0;
        const nextNum =
          unit === '°' ? Math.round(curNum + delta) : Number((curNum + delta).toFixed(2));
        inputEl.value = String(nextNum);
        updatePartPoseAxis(axis, nextNum);
      };

      return el('div', { className: `vx-em-axis-chip ${accentClass}` }, [
        el('span', { className: 'vx-em-axis-tag' }, label),
        el(
          'button',
          {
            type: 'button',
            className: 'vx-em-nudge-btn',
            title: `Decrease ${label} by ${nudgeStep}${unit}`,
            onClick: () => applyNudge(-nudgeStep),
          },
          '−'
        ),
        inputEl,
        el('span', { className: 'vx-em-axis-unit' }, unit),
        el(
          'button',
          {
            type: 'button',
            className: 'vx-em-nudge-btn',
            title: `Increase ${label} by ${nudgeStep}${unit}`,
            onClick: () => applyNudge(nudgeStep),
          },
          '+'
        ),
      ]);
    };

    const dragModeToggle = el('div', { className: 'vx-em-drag-mode-toggle' }, [
      el(
        'button',
        {
          type: 'button',
          className: `vx-em-mini-btn ${this.poseDragMode === 'rotate' ? 'amber' : ''}`,
          title: 'Drag any part in 3D to swing/rotate freely in any direction (no angle limits)',
          onClick: () => {
            this.poseDragMode = 'rotate';
            this.setStatus('Drag Mode: Rotate — pull any part freely in 3D (no angle limits).');
            this.renderTimelineDock();
          },
        },
        'Rotate'
      ),
      el(
        'button',
        {
          type: 'button',
          className: `vx-em-mini-btn ${this.poseDragMode === 'move' ? 'amber' : ''}`,
          title: 'Drag any part in 3D to slide X/Y freely; hold Shift+Drag for forward/back depth (no limits)',
          onClick: () => {
            this.poseDragMode = 'move';
            this.setStatus(
              'Drag Mode: Move — drag freely in 3D, or hold Shift+Drag for forward/back depth (no limits).'
            );
            this.renderTimelineDock();
          },
        },
        'Move'
      ),
    ]);

    const axis6Row = el('div', { className: 'vx-em-axis6-grid' }, [
      makeUnlimitedAxisChip('RX', 'rx', degX, 15, '°', 'rot-x'),
      makeUnlimitedAxisChip('RY', 'ry', degY, 15, '°', 'rot-y'),
      makeUnlimitedAxisChip('RZ', 'rz', degZ, 15, '°', 'rot-z'),
      makeUnlimitedAxisChip('MX', 'px', posX, 0.1, 'm', 'pos-x'),
      makeUnlimitedAxisChip('MY', 'py', posY, 0.1, 'm', 'pos-y'),
      makeUnlimitedAxisChip('MZ', 'pz', posZ, 0.1, 'm', 'pos-z'),
    ]);

    const poseControlsRow = el('div', { className: 'vx-em-pose-controls' }, [
      el('div', { className: 'vx-em-pose-head' }, [
        el('div', { className: 'vx-em-bar-group' }, [
          el('span', { className: 'vx-em-pose-part-label' }, `Posing "${part.name}"`),
          dragModeToggle,
          el(
            'span',
            { className: 'vx-em-axis-hint' },
            this.poseDragMode === 'move'
              ? 'Drag = X/Y · Shift+Drag = Depth · No Limits'
              : 'Drag in 3D or nudge any of 6 axes · No Limits'
          ),
        ]),
        el(
          'button',
          {
            type: 'button',
            className: 'vx-em-mini-btn',
            onClick: () => {
              setFlipbookFramePartTransform(clip, this.activePoseIndex, part.id, {
                rot: [0, 0, 0],
                pos: [0, 0, 0],
              });
              this.animFrame = activeKf.frame;
              this.applyCurrentPoses();
              this.renderTimelineDock();
            },
          },
          'Reset Part'
        ),
      ]),
      axis6Row,
    ]);

    tlBody.appendChild(filmstripRow);
    tlBody.appendChild(poseControlsRow);
  }

  private renderModals(): void {
    this.modalLayerMount.replaceChildren();

    if (this.behaviorModalOpen) {
      const cards = ENTITY_BEHAVIOR_LIST.map((def) =>
        el(
          'button',
          {
            type: 'button',
            className: 'vx-em-beh-pick-card',
            onClick: () => {
              const cfg = createEntityBehaviorConfig(def.type as EntityBehaviorTypeId, this.entity);
              this.entity.behaviors.push(cfg);
              this.behaviorModalOpen = false;
              this.setStatus(`Attached "${def.title}" to ${this.entity.name}.`);
              this.renderModals();
              this.renderRightPanel();
            },
          },
          [
            el('div', { className: 'vx-em-beh-pick-top' }, [
              el('strong', {}, def.title),
              el('span', { className: 'vx-em-beh-badge', style: { color: def.accentHex } }, def.badge),
            ]),
            el('p', {}, def.description),
          ]
        )
      );

      this.modalLayerMount.appendChild(
        el('div', { className: 'vx-em-modal-backdrop' }, [
          el('div', { className: 'vx-em-modal' }, [
            el('div', { className: 'vx-em-modal-head' }, [
              el('span', {}, 'ADD BEHAVIOR TO MODEL'),
              el(
                'button',
                {
                  type: 'button',
                  className: 'vx-em-mini-btn',
                  onClick: () => {
                    this.behaviorModalOpen = false;
                    this.renderModals();
                  },
                },
                'Close'
              ),
            ]),
            el('div', { className: 'vx-em-modal-body' }, cards),
          ]),
        ])
      );
    }

    if (this.exportModalOpen) {
      const { json, metrics } = serializeVoxelEntity(this.entity);
      const textarea = el('textarea', {
        className: 'vx-em-json-box',
        value: json,
      }) as HTMLTextAreaElement;

      this.modalLayerMount.appendChild(
        el('div', { className: 'vx-em-modal-backdrop' }, [
          el('div', { className: 'vx-em-modal' }, [
            el('div', { className: 'vx-em-modal-head' }, [
              el(
                'span',
                {},
                `COMPACT RLE JSON (${(metrics.jsonBytes / 1024).toFixed(2)} KB · ${metrics.compressionRatio}x RLE)`
              ),
              el(
                'button',
                {
                  type: 'button',
                  className: 'vx-em-mini-btn',
                  onClick: () => {
                    this.exportModalOpen = false;
                    this.renderModals();
                  },
                },
                'Close'
              ),
            ]),
            el('div', { className: 'vx-em-modal-body' }, [
              textarea,
              el('div', { className: 'vx-em-bar-group' }, [
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'vx-em-mini-btn amber',
                    onClick: () => {
                      navigator.clipboard?.writeText(textarea.value);
                      this.setStatus(`Copied ${(metrics.jsonBytes / 1024).toFixed(2)} KB JSON.`);
                    },
                  },
                  'Copy JSON'
                ),
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'vx-em-mini-btn',
                    onClick: () => {
                      try {
                        const imported = deserializeVoxelEntity(textarea.value);
                        this.loadEntityAsset(imported, `Imported "${imported.name}" from JSON.`);
                        this.exportModalOpen = false;
                        this.renderModals();
                      } catch (err) {
                        this.setStatus(
                          `Import failed: ${err instanceof Error ? err.message : 'Invalid JSON'}`
                        );
                      }
                    },
                  },
                  'Import JSON'
                ),
              ]),
            ]),
          ]),
        ])
      );
    }
  }

  public destroy(): void {
    this.dispose();
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.keydownHandler);
    this.rootEl.remove();
  }
}
