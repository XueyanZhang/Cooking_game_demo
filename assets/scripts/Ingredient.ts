import {
    _decorator,
    Component,
    Node,
    Graphics,
    UITransform,
    Color,
    Vec3,
    EventTouch,
    tween,
} from 'cc';
import { GameManager, ZoneType } from './GameManager';
const { ccclass, property } = _decorator;

/**
 * Ingredient - 食材交互组件
 *
 * 挂载在每个食材节点上，负责：
 * - Touch 事件驱动的拖拽移动
 * - 点击高亮（黄色）
 * - 放手判定：落入锅区变绿吸附，落入垃圾桶销毁，否则回弹
 *
 * ⚠️ 节点使用 Graphics 组件绘制色块（非 Sprite），
 *    颜色更改需要 clear() + 重新 fill()。
 */
@ccclass('Ingredient')
export class Ingredient extends Component {

    // ── 颜色常量 ──────────────────────────────────────
    static readonly COLOR_NORMAL = new Color(255, 255, 255, 255); // 白色（生）
    static readonly COLOR_HIGHLIGHT = new Color(255, 220, 50, 255); // 黄色（高亮）
    static readonly COLOR_IN_POT = new Color(80, 220, 80, 255); // 绿色（在锅区）

    // ── 私有状态 ──────────────────────────────────────
    private _graphics: Graphics | null = null;
    private _uiTransform: UITransform | null = null;
    private _originPos: Vec3 = new Vec3();
    private _isDragging: boolean = false;
    private _inPot: boolean = false;

    onLoad() {
        this._graphics = this.getComponent(Graphics);
        this._uiTransform = this.getComponent(UITransform);
        this._originPos.set(this.node.position);
    }

    onEnable() {
        this.node.on(Node.EventType.TOUCH_START, this._onTouchStart, this);
        this.node.on(Node.EventType.TOUCH_MOVE, this._onTouchMove, this);
        this.node.on(Node.EventType.TOUCH_END, this._onTouchEnd, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this._onTouchCancel, this);
    }

    onDisable() {
        this.node.off(Node.EventType.TOUCH_START, this._onTouchStart, this);
        this.node.off(Node.EventType.TOUCH_MOVE, this._onTouchMove, this);
        this.node.off(Node.EventType.TOUCH_END, this._onTouchEnd, this);
        this.node.off(Node.EventType.TOUCH_CANCEL, this._onTouchCancel, this);
    }

    // ── Touch 处理 ────────────────────────────────────

    private _onTouchStart(event: EventTouch) {
        if (this._inPot) return;
        event.propagationStopped = true;
        this._isDragging = false;
        this._originPos.set(this.node.position);
        this._setColor(Ingredient.COLOR_HIGHLIGHT);
        this.node.setSiblingIndex(9999);
    }

    private _onTouchMove(event: EventTouch) {
        if (this._inPot) return;
        this._isDragging = true;

        const parent = this.node.parent;
        if (!parent) return;
        const parentTransform = parent.getComponent(UITransform);
        if (!parentTransform) return;

        const touchPos = event.getUILocation();
        const localPos = parentTransform.convertToNodeSpaceAR(
            new Vec3(touchPos.x, touchPos.y, 0)
        );
        this.node.setPosition(localPos.x, localPos.y, 0);
    }

    private _onTouchEnd(event: EventTouch) {
        if (this._inPot) return;

        if (!this._isDragging) {
            // 纯点击：短暂高亮后恢复白色
            this._setColor(Ingredient.COLOR_HIGHLIGHT);
            this.scheduleOnce(() => {
                if (!this._inPot) this._setColor(Ingredient.COLOR_NORMAL);
            }, 0.3);
            return;
        }

        this._isDragging = false;
        this._handleDrop();
    }

    private _onTouchCancel(_event: EventTouch) {
        if (this._inPot) return;
        this._isDragging = false;
        this._snapBack();
    }

    // ── 放手判定逻辑 ──────────────────────────────────

    private _handleDrop() {
        const worldPos = this.node.worldPosition;
        const zones = GameManager.instance?.getDropZones() ?? [];

        for (const zone of zones) {
            if (zone.containsWorldPos(worldPos.x, worldPos.y)) {
                if (zone.zoneType === ZoneType.TRASH) {
                    console.log('[Ingredient] 放入垃圾桶，销毁');
                    this.node.destroy();
                    return;
                } else if (zone.zoneType === ZoneType.POT) {
                    console.log('[Ingredient] 放入锅区');
                    const center = zone.getWorldCenter();
                    const parent = this.node.parent;
                    if (parent) {
                        const pt = parent.getComponent(UITransform);
                        if (pt) {
                            const lc = pt.convertToNodeSpaceAR(
                                new Vec3(center.x, center.y, 0)
                            );
                            tween(this.node)
                                .to(0.15, { position: new Vec3(lc.x, lc.y, 0) })
                                .start();
                        }
                    }
                    this._inPot = true;
                    this._setColor(Ingredient.COLOR_IN_POT);
                    return;
                }
            }
        }

        // 未命中任何区域：回弹
        this._snapBack();
    }

    private _snapBack() {
        this._setColor(Ingredient.COLOR_NORMAL);
        tween(this.node)
            .to(0.2, { position: new Vec3(this._originPos) })
            .start();
    }

    /**
     * 更改 Graphics 颜色：必须 clear() 后重新绘制，
     * 仅修改 fillColor 不会更新已绘制的图形。
     */
    private _setColor(color: Color) {
        const g = this._graphics;
        const uit = this._uiTransform;
        if (!g || !uit) return;

        const w = uit.width;
        const h = uit.height;

        g.clear();
        g.fillColor = color;
        g.rect(-w / 2, -h / 2, w, h);
        g.fill();
    }
}
