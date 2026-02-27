import {
    _decorator,
    Component,
    Node,
    Graphics,
    UITransform,
    Color,
    Label,
    Vec3,
} from 'cc';
import { Customer } from './Customer';
const { ccclass, property } = _decorator;

/** 菜品名称池，随机分配给顾客 */
export const DISH_NAMES = ['红烧肉', '清蒸鱼', '番茄蛋', '宫保鸡', '麻婆豆腐'];

/**
 * CustomerManager - 顾客队列管理器（单例）
 *
 * 负责：
 * - 维护最多 maxSlots 个顾客槽位
 * - 每隔 spawnInterval 秒生成一个新顾客
 * - 顾客离场（超时/交付）后释放槽位
 */
@ccclass('CustomerManager')
export class CustomerManager extends Component {

    private static _instance: CustomerManager | null = null;

    /** 全局单例 */
    static get instance(): CustomerManager | null {
        return CustomerManager._instance;
    }

    // ── 可配置属性 ─────────────────────────────────────────

    @property({ type: Number, tooltip: '最大顾客槽位数' })
    maxSlots: number = 5;

    @property({ type: Number, tooltip: '每隔 N 秒生成一个顾客' })
    spawnInterval: number = 5;

    @property({ type: Number, tooltip: '每个顾客的最大耐心（秒）' })
    customerPatience: number = 15;

    // ── 等待区布局参数（与 GameScene 保持一致）──────────────
    /** 等待区中心 Y 坐标（Canvas 本地空间） */
    private readonly _waitAreaCenterY = 320;
    /** 第一个槽位起始 X */
    private readonly _slotStartX = -280;
    /** 槽位间距 */
    private readonly _slotSpacing = 130;

    // ── 私有状态 ──────────────────────────────────────────
    private _customers: (Customer | null)[] = [];  // 长度始终 = maxSlots
    private _spawnTimer: number = 0;
    private _dishIndex: number = 0;

    // ── 生命周期 ──────────────────────────────────────────

    onLoad() {
        if (CustomerManager._instance && CustomerManager._instance !== this) {
            console.warn('[CustomerManager] 已存在实例，销毁重复节点');
            this.node.destroy();
            return;
        }
        CustomerManager._instance = this;

        // 初始化槽位数组
        for (let i = 0; i < this.maxSlots; i++) {
            this._customers.push(null);
        }

        console.log('[CustomerManager] 初始化完成，最大槽位：', this.maxSlots);
    }

    onDestroy() {
        if (CustomerManager._instance === this) {
            CustomerManager._instance = null;
        }
    }

    update(dt: number) {
        this._spawnTimer += dt;
        if (this._spawnTimer >= this.spawnInterval) {
            this._spawnTimer = 0;
            this._trySpawnCustomer();
        }
    }

    // ── 公开接口 ─────────────────────────────────────────

    /**
     * 顾客离场时由 Customer 组件调用，释放对应槽位。
     */
    onCustomerLeft(customer: Customer) {
        const idx = this._customers.indexOf(customer);
        if (idx !== -1) {
            this._customers[idx] = null;
            console.log(`[CustomerManager] 槽位 ${idx} 已释放，当前占用：${this._occupiedCount()}/${this.maxSlots}`);
        }
    }

    /**
     * 尝试交付菜品
     * 遍历所有顾客，寻找需求匹配且未离场的顾客（优先满足靠前生成的）
     * 返回是否交付成功
     */
    tryDeliver(dishName: string): boolean {
        for (let i = 0; i < this._customers.length; i++) {
            const customer = this._customers[i];
            if (customer && customer.dishName === dishName) {
                console.log(`[CustomerManager] 顾客 ${i} 正在等待 ${dishName}，匹配成功！`);
                customer.depart(); // 成功交付离场
                return true;
            }
        }
        console.log(`[CustomerManager] 当前没有顾客需要 ${dishName}，匹配失败！`);
        return false;
    }

    // ── 私有方法 ──────────────────────────────────────────

    private _trySpawnCustomer() {
        const slotIdx = this._findFreeSlot();
        if (slotIdx === -1) {
            console.log('[CustomerManager] 等待区已满，跳过生成');
            return;
        }
        this._spawnOneCustomer(slotIdx);
    }

    private _findFreeSlot(): number {
        for (let i = 0; i < this._customers.length; i++) {
            if (this._customers[i] === null) return i;
        }
        return -1;
    }

    private _spawnOneCustomer(slotIdx: number) {
        const canvas = this.node.parent;
        if (!canvas) return;

        const dishName = DISH_NAMES[this._dishIndex % DISH_NAMES.length];
        this._dishIndex++;

        // ── 顾客根节点 ──────────────────────────────────
        const customerNode = new Node(`Customer_${slotIdx}`);
        const uiT = customerNode.addComponent(UITransform);
        uiT.setContentSize(Customer.BODY_W, Customer.BODY_H);

        // 身体色块（Graphics 挂在顾客节点本身）
        const bodyG = customerNode.addComponent(Graphics);
        bodyG.fillColor = Customer.COLOR_BODY;
        bodyG.rect(
            -Customer.BODY_W / 2, -Customer.BODY_H / 2,
            Customer.BODY_W, Customer.BODY_H
        );
        bodyG.fill();

        // ── 菜品名称 Label（子节点）──────────────────────
        const labelNode = new Node('DishLabel');
        const labelUIT = labelNode.addComponent(UITransform);
        labelUIT.setContentSize(Customer.BODY_W, 24);
        const label = labelNode.addComponent(Label);
        label.string = dishName;
        label.fontSize = 16;
        label.color = new Color(30, 30, 30, 255);
        label.isBold = true;
        labelNode.setPosition(0, 0, 0);
        customerNode.addChild(labelNode);

        // ── 进度条底色（子节点）──────────────────────────
        const barBgNode = new Node('PatienceBarBg');
        const barBgUIT = barBgNode.addComponent(UITransform);
        barBgUIT.setContentSize(Customer.BAR_W, Customer.BAR_H);
        const barBgG = barBgNode.addComponent(Graphics);
        barBgG.fillColor = Customer.COLOR_BAR_BG;
        barBgG.rect(-Customer.BAR_W / 2, -Customer.BAR_H / 2, Customer.BAR_W, Customer.BAR_H);
        barBgG.fill();
        barBgNode.setPosition(0, Customer.BAR_OFFSET_Y, 0);
        customerNode.addChild(barBgNode);

        // ── 进度条前景（子节点，Customer.ts 将更新此 Graphics）
        const barFgNode = new Node('PatienceBarFg');
        barFgNode.addComponent(UITransform).setContentSize(Customer.BAR_W, Customer.BAR_H);
        barFgNode.addComponent(Graphics); // Customer.ts 会 clear + redraw
        barFgNode.setPosition(0, Customer.BAR_OFFSET_Y, 0);
        customerNode.addChild(barFgNode);

        // ── 挂载 Customer 组件 ────────────────────────────
        const customerComp = customerNode.addComponent(Customer);
        customerComp.dishName = dishName;
        customerComp.patience = this.customerPatience;
        // 注入离场回调，避免 Customer → CustomerManager 循环引用
        customerComp.onDepart = (c) => this.onCustomerLeft(c);

        // ── 定位到槽位 ────────────────────────────────────
        const posX = this._slotStartX + slotIdx * this._slotSpacing;
        customerNode.setPosition(posX, this._waitAreaCenterY, 0);

        canvas.addChild(customerNode);
        this._customers[slotIdx] = customerComp;

        console.log(`[CustomerManager] 生成顾客（${dishName}）于槽位 ${slotIdx}，当前占用：${this._occupiedCount()}/${this.maxSlots}`);
    }

    private _occupiedCount(): number {
        return this._customers.filter(c => c !== null).length;
    }
}
