import {
    _decorator,
    Component,
    Node,
    Graphics,
    UITransform,
    Color,
} from 'cc';
import { GameManager } from './GameManager';
import { DropZone } from './DropZone';
import { ZoneType } from './GameManager';
import { Ingredient } from './Ingredient';
const { ccclass, property } = _decorator;

/**
 * GameScene - 《百味小厨》主场景控制器
 *
 * 步骤 2 新增功能：
 * - 初始化 GameManager
 * - 动态创建锅区、垃圾桶、库存区节点（用 Graphics 绘制纯色方块，无需贴图）
 * - 生成初始食材方块用于验收测试
 */
@ccclass('GameScene')
export class GameScene extends Component {

    /** 关卡总时长（秒），默认 60 秒 */
    @property({ type: Number, tooltip: '关卡时长（秒）' })
    levelDuration: number = 60;

    /** 初始生成的食材数量 */
    @property({ type: Number, tooltip: '初始食材数量' })
    initialIngredientCount: number = 3;

    onLoad() {
        console.log('[GameScene] onLoad - 主场景初始化开始');
    }

    start() {
        console.log('[GameScene] start - 游戏开始，关卡时长：', this.levelDuration, '秒');
        this._setupZones();
        this._spawnIngredients();
    }

    update(deltaTime: number) {
        // 后续步骤中在此处驱动全局计时
    }

    // ── 区域搭建 ─────────────────────────────────────────────────

    private _setupZones() {
        const canvas = this.node.parent; // Canvas 节点
        if (!canvas) return;

        // ① 锅区（橙色，居中偏上）
        const potNode = this._createColorBlock('PotArea', new Color(255, 150, 50, 200), 300, 200);
        potNode.setPosition(0, 100, 0);
        const potZone = potNode.addComponent(DropZone);
        potZone.zoneType = ZoneType.POT;
        canvas.addChild(potNode);

        // ② 垃圾桶（红色，右下角）
        const trashNode = this._createColorBlock('TrashArea', new Color(220, 60, 60, 200), 120, 120);
        trashNode.setPosition(500, -250, 0);
        const trashZone = trashNode.addComponent(DropZone);
        trashZone.zoneType = ZoneType.TRASH;
        canvas.addChild(trashNode);

        // ③ 库存区（蓝色，底部，仅视觉参考，不是 DropZone）
        const stockNode = this._createColorBlock('StockArea', new Color(100, 150, 255, 120), 400, 120);
        stockNode.setPosition(0, -250, 0);
        canvas.addChild(stockNode);

        const gmZones = GameManager.instance?.getDropZones();
        console.log('[GameScene] 已注册区域数：', gmZones?.length ?? 0);
    }

    // ── 食材生成 ─────────────────────────────────────────────────

    private _spawnIngredients() {
        const canvas = this.node.parent;
        if (!canvas) return;

        const count = this.initialIngredientCount;
        const spacing = 100;
        const startX = -((count - 1) * spacing) / 2;

        for (let i = 0; i < count; i++) {
            const ingredientNode = this._createColorBlock(
                `Ingredient_${i}`,
                new Color(255, 255, 255, 255),
                80,
                80
            );
            ingredientNode.setPosition(startX + i * spacing, -250, 0);
            ingredientNode.addComponent(Ingredient);
            canvas.addChild(ingredientNode);
        }

        console.log(`[GameScene] 生成 ${count} 个食材节点`);
    }

    // ── 工具方法：创建纯色方块（Graphics 实现，无需贴图）──────────

    /**
     * 创建一个用 Graphics 填充的纯色矩形节点。
     * - UITransform：提供尺寸，供 DropZone 命中检测使用
     * - Graphics：rect + fill 绘制填充色块，锚点居中 (0.5, 0.5)
     *
     * ⚠️ 原先使用 Sprite 但未赋 SpriteFrame，导致黑屏。
     *    改用 Graphics 后无需任何外部贴图资源即可渲染色块。
     */
    private _createColorBlock(name: string, color: Color, width: number, height: number): Node {
        const node = new Node(name);

        // UITransform 提供尺寸（DropZone 命中检测依赖此组件）
        const uiTransform = node.addComponent(UITransform);
        uiTransform.setContentSize(width, height);

        // Graphics 绘制填充矩形，以节点中心为原点
        const g = node.addComponent(Graphics);
        g.fillColor = color;
        g.rect(-width / 2, -height / 2, width, height);
        g.fill();

        return node;
    }
}
