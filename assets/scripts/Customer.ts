import {
    _decorator,
    Component,
    Node,
    Graphics,
    UITransform,
    Color,
    Label,
    tween,
    Vec3,
} from 'cc';
const { ccclass, property } = _decorator;

/**
 * Customer - 顾客组件
 *
 * 挂载在顾客节点上，负责：
 * - 显示所需菜品名称（Label）
 * - 绘制耐心进度条（Graphics 双层矩形：底色灰 + 前景色）
 * - update() 中线性衰减耐心值并更新进度条
 * - 耐心归零时通知 CustomerManager 并销毁自身
 *
 * ⚠️ 节点使用 Graphics 绘制色块（无 Sprite），与 Ingredient.ts 保持一致。
 */
@ccclass('Customer')
export class Customer extends Component {

    // ── 颜色常量 ──────────────────────────────────────────
    static readonly COLOR_BODY = new Color(255, 200, 100, 230);  // 橙黄色（顾客身体）
    static readonly COLOR_BAR_BG = new Color(60, 60, 60, 200);  // 深灰（进度条底色）
    static readonly COLOR_BAR_OK = new Color(80, 220, 80, 255);  // 绿色（正常耐心）
    static readonly COLOR_BAR_WARN = new Color(255, 180, 0, 255);  // 橙色（耐心 ≤ 50%）
    static readonly COLOR_BAR_CRIT = new Color(220, 60, 60, 255);  // 红色（耐心 ≤ 25%）

    // ── 可配置属性 ─────────────────────────────────────────
    @property({ tooltip: '顾客需要的菜品名称' })
    dishName: string = '招牌菜';

    @property({ tooltip: '最大耐心值（秒）' })
    patience: number = 15;

    // ── 尺寸常量（与 CustomerManager 保持一致）────────────────
    static readonly BODY_W = 80;
    static readonly BODY_H = 80;
    static readonly BAR_W = 80;
    static readonly BAR_H = 10;
    /** 进度条距身体底边的偏移（向下） */
    static readonly BAR_OFFSET_Y = -(Customer.BODY_H / 2 + Customer.BAR_H / 2 + 4);

    // ── 离场回调（由 CustomerManager 注入，避免循环引用）────────
    /**
     * CustomerManager 在生成顾客时注入此回调。
     * 顾客离场（超时或成功交付）时调用，通知管理器释放槽位。
     */
    public onDepart: ((customer: Customer) => void) | null = null;

    // ── 私有状态 ──────────────────────────────────────────
    /** 已流逝秒数 */
    private _timer: number = 0;
    /** 是否已触发离场（防止重复触发） */
    private _departed: boolean = false;

    /** 身体 Graphics（色块） */
    private _bodyG: Graphics | null = null;
    /** 进度条前景 Graphics */
    private _barFgG: Graphics | null = null;

    // ── 生命周期 ──────────────────────────────────────────

    onLoad() {
        // 身体 Graphics（挂在节点自身）
        this._bodyG = this.getComponent(Graphics);

        // 进度条前景：从子节点 'PatienceBarFg' 获取
        const barFgNode = this.node.getChildByName('PatienceBarFg');
        if (barFgNode) {
            this._barFgG = barFgNode.getComponent(Graphics);
        }

        this._drawBody();
        this._drawBarFg(1.0); // 初始满格
    }

    update(dt: number) {
        if (this._departed) return;

        this._timer += dt;
        const ratio = Math.max(0, 1 - this._timer / this.patience);

        this._drawBarFg(ratio);

        if (ratio <= 0) {
            this._onPatienceEmpty();
        }
    }

    // ── 公开接口 ─────────────────────────────────────────

    /** 成功交付后：显示飘字「谢谢！」并在 0.6s 后离场 */
    public depart() {
        if (this._departed) return;
        this._departed = true;
        console.log(`[Customer] 顾客（${this.dishName}）满意离场`);
        this.onDepart?.(this);
        this._showThankYouAndDestroy();
    }

    /** 显示「谢谢！」飘字动画，0.6 秒后销毁顾客节点 */
    private _showThankYouAndDestroy() {
        const floatNode = new Node('ThankYouText');
        floatNode.addComponent(UITransform);
        const label = floatNode.addComponent(Label);
        label.string = '谢谢！';
        label.fontSize = 26;
        label.color = new Color(80, 220, 80, 255);
        label.isBold = true;
        floatNode.setPosition(0, 10, 0);
        this.node.addChild(floatNode);

        tween(floatNode)
            .by(0.6, { position: new Vec3(0, 50, 0) })
            .call(() => {
                this.node.destroy();
            })
            .start();
    }

    // ── 私有方法 ──────────────────────────────────────────

    private _onPatienceEmpty() {
        if (this._departed) return;
        this._departed = true;
        console.log(`[Customer] 顾客（${this.dishName}）耐心耗尽，离场！扣除评分`);
        this.onDepart?.(this);
        this.node.destroy();
    }

    // ── 绘图辅助 ──────────────────────────────────────────

    /** 绘制身体色块 */
    private _drawBody() {
        const g = this._bodyG;
        if (!g) return;
        const w = Customer.BODY_W;
        const h = Customer.BODY_H;
        g.clear();
        g.fillColor = Customer.COLOR_BODY;
        g.rect(-w / 2, -h / 2, w, h);
        g.fill();
    }

    /**
     * 更新前景进度条
     * @param ratio 0~1，剩余耐心比例
     */
    private _drawBarFg(ratio: number) {
        const g = this._barFgG;
        if (!g) return;

        const totalW = Customer.BAR_W;
        const h = Customer.BAR_H;
        const fgW = totalW * ratio;

        // 选色：绿→橙→红
        let color: Color;
        if (ratio > 0.5) color = Customer.COLOR_BAR_OK;
        else if (ratio > 0.25) color = Customer.COLOR_BAR_WARN;
        else color = Customer.COLOR_BAR_CRIT;

        g.clear();
        g.fillColor = color;
        // 从左侧(-totalW/2)开始绘制，宽度随 ratio 缩短
        g.rect(-totalW / 2, -h / 2, fgW, h);
        g.fill();
    }
}
