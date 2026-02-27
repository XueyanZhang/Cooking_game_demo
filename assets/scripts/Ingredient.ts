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
    CCInteger,
    Label,
} from 'cc';
import { GameManager, ZoneType } from './GameManager';
import { CustomerManager } from './CustomerManager';
const { ccclass, property } = _decorator;

// ── 食材类型枚举 ──────────────────────────────────────
/**
 * IngredientType - 食材类别
 *  MAIN_DISH  主菜：经历 RAW → COOKED → BURNT 完整状态机
 *  SIDE_DISH  辅菜：仅 RAW → COOKED，熟后常驻锅中不再变化
 */
export enum IngredientType {
    MAIN_DISH = 0,
    SIDE_DISH = 1,
}

// ── 烹饪状态枚举 ──────────────────────────────────────
/**
 * CookingState - 食材的烹饪生命周期
 *  RAW    白色：刚放入锅前和锅中初始状态（生）
 *  COOKED 绿色：达到 cookedTime 后变熟
 *  BURNT  黑色：仅主菜，达到 burntTime 后焦糊，不可用
 */
export enum CookingState {
    RAW = 0,
    COOKED = 1,
    BURNT = 2,
}

/**
 * Ingredient - 食材交互组件
 *
 * 挂载在每个食材节点上，负责：
 * - Touch 事件驱动的拖拽移动
 * - 点击高亮（黄色）
 * - 放手判定：落入锅区开始计时（白→绿→黑），落入垃圾桶销毁，否则回弹
 * - 烹饪状态机：RAW → COOKED → BURNT
 *
 * ⚠️ 节点使用 Graphics 组件绘制色块（非 Sprite），
 *    颜色更改需要 clear() + 重新 fill()。
 */
@ccclass('Ingredient')
export class Ingredient extends Component {

    // ── 颜色常量 ──────────────────────────────────────
    static readonly COLOR_NORMAL = new Color(255, 255, 255, 255);    // 白色（生）
    static readonly COLOR_HIGHLIGHT = new Color(255, 220, 50, 255);  // 黄色（高亮）
    static readonly COLOR_IN_POT = new Color(255, 255, 255, 255);    // 白色（刚入锅，RAW）
    static readonly COLOR_COOKED = new Color(80, 220, 80, 255);      // 绿色（熟）
    static readonly COLOR_BURNT = new Color(40, 40, 40, 255);        // 黑色（焦糊）
    static readonly COLOR_SIDE_COOKED = new Color(100, 200, 255, 255); // 天蓝色（辅菜熟）

    // ── 食材类型 ──────────────────────────────────────
    // ⚠️ Cocos Creator 不支持将 TS enum 直接作为 type 参数，须改用 CCInteger
    @property({
        type: CCInteger,
        tooltip: '食材类别：0=MAIN_DISH 主菜（有焦糊）/ 1=SIDE_DISH 辅菜（无焦糊，常驻锅中）'
    })
    ingredientType: IngredientType = IngredientType.MAIN_DISH;

    // ── 食材需求属性 ──────────────────────────────────
    @property({ tooltip: '当前食材代表的菜品名称（用于交付匹配顾客）' })
    dishName: string = '';

    // ── 可配置烹饪参数 ────────────────────────────────
    @property({ tooltip: '变熟所需秒数（RAW → COOKED）' })
    cookedTime: number = 5;

    @property({ tooltip: '变焦糊所需秒数（仅主菜有效，RAW → BURNT，需大于 cookedTime）' })
    burntTime: number = 8;

    // ── 私有状态 ──────────────────────────────────────
    private _graphics: Graphics | null = null;
    private _uiTransform: UITransform | null = null;
    private _originPos: Vec3 = new Vec3();
    private _isDragging: boolean = false;
    private _inPot: boolean = false;

    /** 当前烹饪状态 */
    private _cookingState: CookingState = CookingState.RAW;
    /** 进入锅区后的累计计时（秒） */
    private _cookTimer: number = 0;
    /** 是否正在烹饪（锅中且未焦糊） */
    private _isCooking: boolean = false;

    /** 上次点击时间，用于双击检测 */
    private _lastTapTime: number = 0;

    // ── 公开只读访问器 ────────────────────────────────
    get cookingState(): CookingState { return this._cookingState; }
    get isBurnt(): boolean { return this._cookingState === CookingState.BURNT; }
    get isSideDish(): boolean { return this.ingredientType === IngredientType.SIDE_DISH; }
    /** 辅菜熟成后视为可随时取用（参与交付） */
    get isReadyToServe(): boolean {
        if (this.isSideDish) return this._cookingState === CookingState.COOKED;
        return this._cookingState === CookingState.COOKED;
    }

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

    // ── 每帧更新：烹饪计时 ───────────────────────────

    update(dt: number) {
        if (!this._isCooking) return;

        this._cookTimer += dt;

        if (this._cookingState === CookingState.RAW && this._cookTimer >= this.cookedTime) {
            this._enterState(CookingState.COOKED);
        }

        // 焦糊逻辑仅对主菜生效；辅菜熟后已停止计时，不会进入此分支
        if (
            this.ingredientType === IngredientType.MAIN_DISH &&
            this._cookingState === CookingState.COOKED &&
            this._cookTimer >= this.burntTime
        ) {
            this._enterState(CookingState.BURNT);
        }
    }

    // ── 状态进入 ─────────────────────────────────────

    private _enterState(state: CookingState) {
        this._cookingState = state;
        switch (state) {
            case CookingState.COOKED:
                if (this.ingredientType === IngredientType.SIDE_DISH) {
                    // 辅菜：变熟后使用独特颜色，停止计时，常驻锅中
                    console.log('[Ingredient] 辅菜状态变化：RAW → COOKED（常驻锅中，不会焦糊）');
                    this._setColor(Ingredient.COLOR_SIDE_COOKED);
                    this._isCooking = false; // 辅菜熟后停止计时，永不焦糊
                } else {
                    console.log('[Ingredient] 主菜状态变化：RAW → COOKED（变熟）');
                    this._setColor(Ingredient.COLOR_COOKED);
                }
                break;
            case CookingState.BURNT:
                console.log('[Ingredient] 主菜状态变化：COOKED → BURNT（焦糊）');
                this._setColor(Ingredient.COLOR_BURNT);
                this._isCooking = false; // 焦糊后停止计时
                break;
        }
    }

    // ── Touch 处理 ────────────────────────────────────

    private _onTouchStart(event: EventTouch) {
        // 焦糊食材仍可被拖拽到垃圾桶，但不可拖入锅区
        event.propagationStopped = true;
        this._isDragging = false;
        this._originPos.set(this.node.position);
        if (!this._inPot) {
            this._setColor(Ingredient.COLOR_HIGHLIGHT);
        }
        this.node.setSiblingIndex(9999);
    }

    private _onTouchMove(event: EventTouch) {
        // 焦糊状态下仍然允许拖动（以便扔到垃圾桶）
        // 熟 / 焦糊状态下可从锅中拖出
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
        if (!this._isDragging) {
            // 纯点击：判断双击交付或短暂高亮
            const now = Date.now();
            if (now - this._lastTapTime < 300 && this.isReadyToServe && this._inPot) {
                // 双击在锅里且熟了的食材，尝试交付
                this._handleDeliver();
                this._lastTapTime = 0; // 防止三连击再次触发
                return;
            }
            this._lastTapTime = now;

            if (!this._inPot) {
                this._setColor(Ingredient.COLOR_HIGHLIGHT);
                this.scheduleOnce(() => {
                    if (!this._inPot) this._setColor(Ingredient.COLOR_NORMAL);
                }, 0.3);
            }
            return;
        }

        this._isDragging = false;
        this._handleDrop();
    }

    /** 尝试交付当前食材 */
    private _handleDeliver() {
        console.log(`[Ingredient] 玩家双击菜品 [${this.dishName}]，尝试交付...`);
        const cm = CustomerManager.instance;
        if (!cm) return;

        const success = cm.tryDeliver(this.dishName);
        if (success) {
            // 交付成功
            GameManager.instance?.addGold(1);

            // 将食材重置回初始状态，方便重复试玩
            this._inPot = false;
            this._isCooking = false;
            this._cookTimer = 0;
            this._enterState(CookingState.RAW);
            this._snapBack();
        } else {
            // 交付失败
            this._showFloatText("上错了！");
        }
    }

    /** 显示浮动文字动画 */
    private _showFloatText(msg: string) {
        const floatNode = new Node("FloatText");
        const uiTransform = floatNode.addComponent(UITransform);
        // 让文字不会拦截点击
        const label = floatNode.addComponent(Label);
        label.string = msg;
        label.fontSize = 24;
        label.color = new Color(255, 60, 60, 255);
        label.isBold = true;

        floatNode.setPosition(0, 50, 0); // 浮在食材上方
        this.node.addChild(floatNode);

        // 向上漂浮并变透明
        tween(floatNode)
            .by(0.8, { position: new Vec3(0, 40, 0) })
            .call(() => {
                floatNode.destroy();
            })
            .start();
    }

    private _onTouchCancel(_event: EventTouch) {
        this._isDragging = false;
        if (!this._inPot) {
            this._snapBack();
        } else {
            // 取消时吸回锅区中心
            this._restoreStateColor();
        }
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
                    if (this._inPot) {
                        // 已在锅中：吸回中心
                        this._snapToZoneCenter(zone);
                        return;
                    }
                    if (this._cookingState === CookingState.BURNT) {
                        // 焦糊食材不能重新下锅
                        console.log('[Ingredient] 焦糊食材不可再次入锅，回弹');
                        this._snapBack();
                        return;
                    }
                    console.log('[Ingredient] 放入锅区，开始烹饪计时');
                    this._snapToZoneCenter(zone);
                    this._inPot = true;
                    this._isCooking = true;
                    this._cookTimer = 0;
                    this._cookingState = CookingState.RAW;
                    this._setColor(Ingredient.COLOR_IN_POT);
                    return;
                }
            }
        }

        // 未命中任何区域
        if (this._inPot) {
            // 从锅中拖出但未命中垃圾桶：判断状态
            const canLeave =
                this._cookingState === CookingState.COOKED ||
                this._cookingState === CookingState.BURNT;

            if (canLeave) {
                // 熟/焦糊（主菜）或 熟（辅菜）均可从锅中取出
                this._inPot = false;
                this._isCooking = false;
                const typeLabel = this.ingredientType === IngredientType.SIDE_DISH ? '辅菜' : '主菜';
                console.log(`[Ingredient] ${typeLabel}已从锅区取出（状态：${CookingState[this._cookingState]}）`);
                this._restoreStateColor();
            } else {
                // 生的不允许随意拖出：吸回锅中心
                const zones2 = GameManager.instance?.getDropZones() ?? [];
                const pot = zones2.find(z => z.zoneType === ZoneType.POT);
                if (pot) this._snapToZoneCenter(pot);
                else this._snapBack();
            }
        } else {
            this._snapBack();
        }
    }

    // ── 辅助方法 ──────────────────────────────────────

    /** 吸附到区域中心 */
    private _snapToZoneCenter(zone: { getWorldCenter: () => { x: number; y: number } }) {
        const center = zone.getWorldCenter();
        const parent = this.node.parent;
        if (!parent) return;
        const pt = parent.getComponent(UITransform);
        if (!pt) return;
        const lc = pt.convertToNodeSpaceAR(new Vec3(center.x, center.y, 0));
        tween(this.node)
            .to(0.15, { position: new Vec3(lc.x, lc.y, 0) })
            .start();
    }

    private _snapBack() {
        this._setColor(Ingredient.COLOR_NORMAL);
        tween(this.node)
            .to(0.2, { position: new Vec3(this._originPos) })
            .start();
    }

    /** 根据当前烹饪状态恢复对应颜色 */
    private _restoreStateColor() {
        switch (this._cookingState) {
            case CookingState.RAW:
                this._setColor(Ingredient.COLOR_IN_POT);
                break;
            case CookingState.COOKED:
                // 辅菜熟色（天蓝）vs 主菜熟色（绿）
                this._setColor(
                    this.ingredientType === IngredientType.SIDE_DISH
                        ? Ingredient.COLOR_SIDE_COOKED
                        : Ingredient.COLOR_COOKED
                );
                break;
            case CookingState.BURNT:
                this._setColor(Ingredient.COLOR_BURNT);
                break;
        }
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
