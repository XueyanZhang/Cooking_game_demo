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
 * 步骤 6.1 更新：
 * - 库存区食材（isStockItem=true）单击时克隆食材入锅，份数递减
 * - 份数归零后不再响应点击
 * - 拖拽至垃圾桶销毁的逻辑保持不变
 * - 成功交付后，锅中熟食节点直接 destroy()，不再回弹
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

    // ── 步骤 6.1：库存区管理 ──────────────────────────
    /** 是否为库存区食材（true = 单击出菜到锅，false = 锅中熟食） */
    @property({ tooltip: '是否为库存区食材（单击入锅模式）' })
    isStockItem: boolean = false;

    /** 当前剩余份数（库存区食材专用） */
    @property({ type: CCInteger, tooltip: '初始份数（库存区食材专用）' })
    stockCount: number = 3;

    /** 目标锅区节点（库存区食材克隆入锅时使用） */
    public potTargetNode: Node | null = null;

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

    /** 上次点击时间，用于双击检测（锅中食材） */
    private _lastTapTime: number = 0;

    /** 上次生成锅中食材的时间，防止双击重复生成（库存食材专用） */
    private _lastSpawnTime: number = 0;

    /** 库存区份数 Label（只库存食材有） */
    private _stockLabel: Label | null = null;

    // ── 公开只读访问器 ────────────────────────────────
    get cookingState(): CookingState { return this._cookingState; }
    get isBurnt(): boolean { return this._cookingState === CookingState.BURNT; }
    get isSideDish(): boolean { return this.ingredientType === IngredientType.SIDE_DISH; }
    get isReadyToServe(): boolean {
        return this._cookingState === CookingState.COOKED;
    }

    onLoad() {
        this._graphics = this.getComponent(Graphics);
        this._uiTransform = this.getComponent(UITransform);
        this._originPos.set(this.node.position);

        if (this.isStockItem) {
            this._createStockLabel();
        }
    }

    /**
     * 由 _handleStockClick 在 addChild 之后同步调用，
     * 将此节点切换为「锅中烹饪」状态，无需帧延迟。
     */
    public startCooking() {
        this._inPot = true;
        this._isCooking = true;
        this._cookTimer = 0;
        this._cookingState = CookingState.RAW;
        this._setColor(Ingredient.COLOR_IN_POT);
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

        // 焦糊逻辑仅对主菜生效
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
                    console.log('[Ingredient] 辅菜状态变化：RAW → COOKED（常驻锅中，不会焦糊）');
                    this._setColor(Ingredient.COLOR_SIDE_COOKED);
                    this._isCooking = false;
                } else {
                    console.log('[Ingredient] 主菜状态变化：RAW → COOKED（变熟）');
                    this._setColor(Ingredient.COLOR_COOKED);
                }
                break;
            case CookingState.BURNT:
                console.log('[Ingredient] 主菜状态变化：COOKED → BURNT（焦糊）');
                this._setColor(Ingredient.COLOR_BURNT);
                this._isCooking = false;
                break;
        }
    }

    // ── Touch 处理 ────────────────────────────────────

    private _onTouchStart(event: EventTouch) {
        event.propagationStopped = true;
        this._isDragging = false;
        this._originPos.set(this.node.position);

        if (this.isStockItem) {
            // 库存区食材：只判断是否有剩余份数，不高亮（避免误操作感知）
            return;
        }

        if (!this._inPot) {
            this._setColor(Ingredient.COLOR_HIGHLIGHT);
        }
        this.node.setSiblingIndex(9999);
    }

    private _onTouchMove(event: EventTouch) {
        if (this.isStockItem) {
            // 库存区食材不支持拖拽入锅（单击模式），但保留拖拽到垃圾桶的能力
            // 此处允许拖动，_handleDrop 会判断是否命中垃圾桶
        }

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
            // ── 纯点击 ───────────────────────────────
            if (this.isStockItem) {
                // 库存区食材：单击出菜入锅
                this._handleStockClick();
                return;
            }

            // 锅中食材：双击交付
            const now = Date.now();
            if (now - this._lastTapTime < 300 && this.isReadyToServe && this._inPot) {
                this._handleDeliver();
                this._lastTapTime = 0;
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

    // ── 步骤 6.1：库存区单击出菜 ─────────────────────

    /**
     * 库存区食材单击：
     * 1. 份数 -1；归零后不再响应
     * 2. 在对应锅区克隆出一个新食材节点并立即开始烹饪
     */
    private _handleStockClick() {
        if (this.stockCount <= 0) {
            console.log(`[Ingredient] ${this.dishName} 库存已空，点击无效`);
            return;
        }

        // 防止双击在 400ms 内重复生成两份（双击只产生一份）
        const now = Date.now();
        if (now - this._lastSpawnTime < 400) {
            console.log(`[Ingredient] ${this.dishName} 生成冷却中，忽略此次点击`);
            return;
        }
        this._lastSpawnTime = now;

        this.stockCount--;
        this._updateStockLabel();

        console.log(`[Ingredient] 单击 ${this.dishName}，加入锅中，剩余份数：${this.stockCount}`);

        // 优先使用指定目标锅区节点；否则退化为第一个 POT 区域
        const targetPotNode = this.potTargetNode;
        let potZone: { getWorldCenter: () => { x: number; y: number } } | null = null;

        if (targetPotNode) {
            const dz = targetPotNode.getComponent('DropZone') as unknown as { getWorldCenter: () => { x: number; y: number } } | null;
            potZone = dz ?? null;
        }

        if (!potZone) {
            const zones = GameManager.instance?.getDropZones() ?? [];
            potZone = zones.find(z => z.zoneType === ZoneType.POT) ?? null;
        }

        if (!potZone) {
            console.warn('[Ingredient] 找不到锅区，无法放入食材');
            return;
        }

        const canvas = this.node.parent;
        if (!canvas) return;

        // ── 创建锅中食材节点 ─────────────────────────
        const potNode = new Node(`${this.dishName}_InPot`);
        const w = 80, h = 80;

        const uiT = potNode.addComponent(UITransform);
        uiT.setContentSize(w, h);

        const g = potNode.addComponent(Graphics);
        g.fillColor = Ingredient.COLOR_IN_POT;
        g.rect(-w / 2, -h / 2, w, h);
        g.fill();

        // 菜名标签
        const labelNode = new Node('DishLabel');
        labelNode.addComponent(UITransform).setContentSize(w, 24);
        const label = labelNode.addComponent(Label);
        label.string = this.dishName;
        label.fontSize = 16;
        label.color = new Color(30, 30, 30, 255);
        label.isBold = true;
        potNode.addChild(labelNode);

        // 挂载 Ingredient 组件
        const comp = potNode.addComponent(Ingredient);
        comp.dishName = this.dishName;
        comp.ingredientType = this.ingredientType;
        comp.cookedTime = this.cookedTime;
        comp.burntTime = this.burntTime;
        comp.isStockItem = false;

        // 定位到锅区中心
        const center = potZone.getWorldCenter();
        const canvasUIT = canvas.getComponent(UITransform);
        if (canvasUIT) {
            const localCenter = canvasUIT.convertToNodeSpaceAR(new Vec3(center.x, center.y, 0));
            potNode.setPosition(localCenter.x, localCenter.y, 0);
        }

        // addChild 会同步触发 onLoad/onEnable，之后再调用 startCooking 是安全的
        canvas.addChild(potNode);
        comp.startCooking();
    }

    /** 尝试交付当前食材（锅中食材双击触发） */
    private _handleDeliver() {
        console.log(`[Ingredient] 玩家双击菜品 [${this.dishName}]，尝试交付...`);
        const cm = CustomerManager.instance;
        if (!cm) return;

        const success = cm.tryDeliver(this.dishName);
        if (success) {
            // 步骤 6.1：交付成功后直接销毁（不再回弹到库存区）
            GameManager.instance?.addGold(1);
            console.log(`[Ingredient] ${this.dishName} 交付成功，销毁锅中食材节点`);
            this.node.destroy();
        } else {
            this._showFloatText('上错了！');
        }
    }

    /** 显示浮动文字动画 */
    private _showFloatText(msg: string) {
        const floatNode = new Node('FloatText');
        floatNode.addComponent(UITransform);
        const label = floatNode.addComponent(Label);
        label.string = msg;
        label.fontSize = 24;
        label.color = new Color(255, 60, 60, 255);
        label.isBold = true;

        floatNode.setPosition(0, 50, 0);
        this.node.addChild(floatNode);

        tween(floatNode)
            .by(0.8, { position: new Vec3(0, 40, 0) })
            .call(() => {
                floatNode.destroy();
            })
            .start();
    }

    private _onTouchCancel(_event: EventTouch) {
        this._isDragging = false;
        if (this.isStockItem) {
            // 库存区食材取消时回弹到原位
            this._snapBack();
            return;
        }
        if (!this._inPot) {
            this._snapBack();
        } else {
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
                    if (this.isStockItem) {
                        // 库存区食材不能直接拖进锅，回弹
                        this._snapBack();
                        return;
                    }
                    if (this._inPot) {
                        this._snapToZoneCenter(zone);
                        return;
                    }
                    if (this._cookingState === CookingState.BURNT) {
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
        if (!this.isStockItem && this._inPot) {
            const canLeave =
                this._cookingState === CookingState.COOKED ||
                this._cookingState === CookingState.BURNT;

            if (canLeave) {
                this._inPot = false;
                this._isCooking = false;
                const typeLabel = this.ingredientType === IngredientType.SIDE_DISH ? '辅菜' : '主菜';
                console.log(`[Ingredient] ${typeLabel}已从锅区取出（状态：${CookingState[this._cookingState]}）`);
                this._restoreStateColor();
            } else {
                const zones2 = GameManager.instance?.getDropZones() ?? [];
                const pot = zones2.find(z => z.zoneType === ZoneType.POT);
                if (pot) this._snapToZoneCenter(pot);
                else this._snapBack();
            }
        } else {
            this._snapBack();
        }
    }

    // ── 库存标签 ──────────────────────────────────────

    /** 在库存食材上方创建份数标签 */
    private _createStockLabel() {
        const labelNode = new Node('StockCountLabel');
        labelNode.addComponent(UITransform).setContentSize(60, 24);
        this._stockLabel = labelNode.addComponent(Label);
        this._stockLabel.string = `x${this.stockCount}`;
        this._stockLabel.fontSize = 18;
        this._stockLabel.color = new Color(255, 240, 50, 255);
        this._stockLabel.isBold = true;
        // 显示在食材上方
        labelNode.setPosition(0, 52, 0);
        this.node.addChild(labelNode);
    }

    /** 更新份数显示；归零时变灰 */
    private _updateStockLabel() {
        if (!this._stockLabel) return;
        this._stockLabel.string = `x${this.stockCount}`;
        if (this.stockCount <= 0) {
            this._stockLabel.color = new Color(150, 150, 150, 200);
            // 食材本体变灰表示缺货
            this._setColor(new Color(180, 180, 180, 200));
        }
    }

    // ── 辅助方法 ──────────────────────────────────────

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
        if (!this.isStockItem) {
            this._setColor(Ingredient.COLOR_NORMAL);
        }
        tween(this.node)
            .to(0.2, { position: new Vec3(this._originPos) })
            .start();
    }

    private _restoreStateColor() {
        switch (this._cookingState) {
            case CookingState.RAW:
                this._setColor(Ingredient.COLOR_IN_POT);
                break;
            case CookingState.COOKED:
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
