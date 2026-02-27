import { _decorator, Component } from 'cc';
const { ccclass } = _decorator;

/**
 * 区域类型枚举
 * POT   - 锅区：食材放入后进入烹饪状态
 * TRASH - 垃圾桶：食材放入后立即销毁
 */
export enum ZoneType {
    POT = 0,   // 锅区：食材放入后进入烹饪状态
    TRASH = 1,   // 垃圾桶：食材放入后立即销毁
}

/**
 * DropZone 接口，避免循环引用
 */
export interface IDropZone {
    zoneType: ZoneType;
    containsWorldPos(worldX: number, worldY: number): boolean;
    getWorldCenter(): { x: number; y: number };
}

/**
 * GameManager - 单例管理器
 *
 * 负责：
 * - 持有场景中所有已注册的 DropZone 列表
 * - 供 Ingredient 在放手时查询命中的区域
 */
@ccclass('GameManager')
export class GameManager extends Component {

    private static _instance: GameManager | null = null;

    /** 获取全局单例 */
    static get instance(): GameManager | null {
        return GameManager._instance;
    }

    private _dropZones: IDropZone[] = [];

    /** 当前玩家持有的金币数 */
    public gold: number = 0;

    onLoad() {
        if (GameManager._instance && GameManager._instance !== this) {
            console.warn('[GameManager] 已存在实例，销毁重复节点');
            this.node.destroy();
            return;
        }
        GameManager._instance = this;
        console.log('[GameManager] 初始化完成');
    }

    onDestroy() {
        if (GameManager._instance === this) {
            GameManager._instance = null;
        }
    }

    /** 注册一个 DropZone */
    registerZone(zone: IDropZone) {
        if (this._dropZones.indexOf(zone) === -1) {
            this._dropZones.push(zone);
        }
    }

    /** 注销一个 DropZone */
    unregisterZone(zone: IDropZone) {
        const idx = this._dropZones.indexOf(zone);
        if (idx !== -1) {
            this._dropZones.splice(idx, 1);
        }
    }

    /** 获取所有已注册的 DropZone */
    getDropZones(): IDropZone[] {
        return this._dropZones;
    }

    /** 增加金币 */
    addGold(amount: number) {
        this.gold += amount;
        console.log(`[GameManager] 金币增加 ${amount}，当前总金币：${this.gold}`);
    }
}
