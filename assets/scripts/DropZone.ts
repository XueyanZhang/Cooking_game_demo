import { _decorator, Component, UITransform, Enum } from 'cc';
import { GameManager, IDropZone, ZoneType } from './GameManager';
const { ccclass, property } = _decorator;

/**
 * DropZone - 可放置区域组件
 *
 * 挂载在「锅区」或「垃圾桶」节点上。
 * 向 GameManager 注册自身，并提供世界坐标命中检测。
 */
@ccclass('DropZone')
export class DropZone extends Component implements IDropZone {

    @property({
        type: Enum(ZoneType),   // ✅ 数字枚举必须用 Enum() 包裹，否则报 [object Object] 错误
        tooltip: '区域类型：0=POT锅区，1=TRASH垃圾桶',
    })
    zoneType: ZoneType = ZoneType.POT;


    onLoad() {
        // 向 GameManager 注册
        if (GameManager.instance) {
            GameManager.instance.registerZone(this);
        } else {
            console.warn('[DropZone] GameManager 未初始化，将在 start 中重试');
        }
    }

    start() {
        // onLoad 时 GameManager 可能尚未就绪，双重保险
        if (GameManager.instance) {
            GameManager.instance.registerZone(this);
        }
    }

    onDestroy() {
        if (GameManager.instance) {
            GameManager.instance.unregisterZone(this);
        }
    }

    /**
     * 判断给定的世界坐标是否落在本区域矩形内
     */
    containsWorldPos(worldX: number, worldY: number): boolean {
        const uiTransform = this.getComponent(UITransform);
        if (!uiTransform) return false;

        // 将世界坐标转换为节点本地坐标
        const localPos = uiTransform.convertToNodeSpaceAR({ x: worldX, y: worldY, z: 0 } as any);
        const w = uiTransform.width;
        const h = uiTransform.height;
        // UITransform 锚点默认 (0.5, 0.5)
        return (
            localPos.x >= -w / 2 &&
            localPos.x <= w / 2 &&
            localPos.y >= -h / 2 &&
            localPos.y <= h / 2
        );
    }

    /**
     * 返回本区域的世界坐标中心点
     */
    getWorldCenter(): { x: number; y: number } {
        const pos = this.node.worldPosition;
        return { x: pos.x, y: pos.y };
    }
}
