import {
    _decorator,
    Component,
    Node,
    Graphics,
    UITransform,
    Color,
    Label,
} from 'cc';
import { GameManager } from './GameManager';
import { DropZone } from './DropZone';
import { ZoneType } from './GameManager';
import { Ingredient, IngredientType } from './Ingredient';
import { CustomerManager, DISH_NAMES } from './CustomerManager';
const { ccclass, property } = _decorator;

/**
 * GameScene - 《百味小厨》主场景控制器
 *
 * 步骤 5 新增功能：
 * - 新增顾客等待区背景色块（屏幕上方）
 * - 创建 CustomerManager 节点并启动顾客生成系统
 * - 顾客每隔数秒依次出现，耐心条实时衰减，超时自动离场
 */
@ccclass('GameScene')
export class GameScene extends Component {

    /** 关卡总时长（秒），默认 60 秒 */
    @property({ type: Number, tooltip: '关卡时长（秒）' })
    levelDuration: number = 60;

    /** 初始生成的食材数量 */
    @property({ type: Number, tooltip: '初始食材数量' })
    initialIngredientCount: number = 3;

    /** 主菜锅区节点引用（供食材单击入锅时定位） */
    private _mainPotNode: Node | null = null;
    /** 辅菜锅区节点引用 */
    private _sidePotNode: Node | null = null;

    onLoad() {
        console.log('[GameScene] onLoad - 主场景初始化开始');
    }

    start() {
        console.log('[GameScene] start - 游戏开始，关卡时长：', this.levelDuration, '秒');
        this._setupZones();
        this._setupCustomerArea();
        this._spawnIngredients();
        this._startCustomerManager();
    }

    update(deltaTime: number) {
        // 后续步骤中在此处驱动全局计时
    }

    // ── 区域搭建 ─────────────────────────────────────────────────

    private _setupZones() {
        const canvas = this.node.parent; // Canvas 节点
        if (!canvas) return;

        // ① 主菜锅区（橙色，居中偏上）
        const potNode = this._createColorBlock('PotArea_Main', new Color(255, 150, 50, 200), 280, 180);
        potNode.setPosition(-180, 120, 0);
        const potZone = potNode.addComponent(DropZone);
        potZone.zoneType = ZoneType.POT;
        canvas.addChild(potNode);
        this._mainPotNode = potNode;

        // ② 辅菜锅区（蓝色，居中偏上，右侧）
        const sidePotNode = this._createColorBlock('PotArea_Side', new Color(80, 160, 220, 200), 180, 140);
        sidePotNode.setPosition(200, 120, 0);
        const sidePotZone = sidePotNode.addComponent(DropZone);
        sidePotZone.zoneType = ZoneType.POT;
        canvas.addChild(sidePotNode);
        this._sidePotNode = sidePotNode;

        // ③ 垃圾桶（红色，右下角）
        const trashNode = this._createColorBlock('TrashArea', new Color(220, 60, 60, 200), 120, 120);
        trashNode.setPosition(500, -300, 0);
        const trashZone = trashNode.addComponent(DropZone);
        trashZone.zoneType = ZoneType.TRASH;
        canvas.addChild(trashNode);

        // ④ 库存区（半透明灰，底部，仅视觉参考）
        const stockNode = this._createColorBlock('StockArea', new Color(160, 160, 160, 80), 600, 80);
        stockNode.setPosition(0, -300, 0);
        canvas.addChild(stockNode);

        const gmZones = GameManager.instance?.getDropZones();
        console.log('[GameScene] 已注册区域数：', gmZones?.length ?? 0);
    }

    // ── 顾客等待区 ────────────────────────────────────────────

    /**
     * 在屏幕上方创建顾客等待区背景色块（紫色半透明占位）。
     * 实际顾客节点由 CustomerManager 动态生成并添加到同一 Canvas。
     */
    private _setupCustomerArea() {
        const canvas = this.node.parent;
        if (!canvas) return;

        const waitAreaNode = this._createColorBlock(
            'CustomerWaitArea',
            new Color(160, 100, 220, 60),  // 淡紫半透明
            700, 140
        );
        waitAreaNode.setPosition(0, 320, 0);
        canvas.addChild(waitAreaNode);

        console.log('[GameScene] 顾客等待区已创建');
    }

    /**
     * 创建 CustomerManager 节点并挂载组件，启动顾客生成系统。
     * CustomerManager 自身实现 update() 驱动定时生成。
     */
    private _startCustomerManager() {
        const canvas = this.node.parent;
        if (!canvas) return;

        const cmNode = new Node('CustomerManager');
        const cm = cmNode.addComponent(CustomerManager);
        cm.maxSlots = 5;
        cm.spawnInterval = 5;   // 每 5 秒生成一个顾客
        cm.customerPatience = 15; // 每个顾客耐心 15 秒
        canvas.addChild(cmNode);

        console.log('[GameScene] CustomerManager 已启动');
    }

    // ── 食材生成 ─────────────────────────────────────────────────

    private _spawnIngredients() {
        const canvas = this.node.parent;
        if (!canvas) return;

        // ── 主菜食材（白色，底部第一排）─────────────────
        const mainCount = this.initialIngredientCount;
        const mainSpacing = 100;
        const mainStartX = -((mainCount - 1) * mainSpacing) / 2;

        for (let i = 0; i < mainCount; i++) {
            const dishName = DISH_NAMES[i % DISH_NAMES.length];
            const node = this._createColorBlock(
                `MainIngredient_${i}`,
                new Color(255, 255, 255, 255),
                80, 80
            );
            node.setPosition(mainStartX + i * mainSpacing, -300, 0);

            // 加个显示菜名的标签子节点
            const labelNode = new Node('DishLabel');
            labelNode.addComponent(UITransform).setContentSize(80, 24);
            const label = labelNode.addComponent(Label);
            label.string = dishName;
            label.fontSize = 16;
            label.color = new Color(30, 30, 30, 255);
            label.isBold = true;
            node.addChild(labelNode);

            const comp = node.addComponent(Ingredient);
            comp.dishName = dishName;
            comp.ingredientType = IngredientType.MAIN_DISH;
            comp.cookedTime = 5;
            comp.burntTime = 8;
            comp.isStockItem = true;
            comp.stockCount = 3;
            comp.potTargetNode = this._mainPotNode;  // 主菜 → 主锅
            canvas.addChild(node);
        }

        // ── 辅菜食材（青色，底部第二排，右侧）────────────
        const sideCount = 2;
        const sideSpacing = 100;
        const sideStartX = 150;

        for (let i = 0; i < sideCount; i++) {
            // 给辅菜随机分配名字来测试
            const sideDishName = DISH_NAMES[(mainCount + i) % DISH_NAMES.length];
            const node = this._createColorBlock(
                `SideIngredient_${i}`,
                new Color(180, 230, 255, 255), // 浅蓝：辅菜视觉区分
                80, 80
            );
            node.setPosition(sideStartX + i * sideSpacing, -230, 0);

            // 加个显示菜名的标签子节点
            const labelNode = new Node('DishLabel');
            labelNode.addComponent(UITransform).setContentSize(80, 24);
            const label = labelNode.addComponent(Label);
            label.string = sideDishName;
            label.fontSize = 16;
            label.color = new Color(30, 30, 30, 255);
            label.isBold = true;
            node.addChild(labelNode);

            const comp = node.addComponent(Ingredient);
            comp.dishName = sideDishName;
            comp.ingredientType = IngredientType.SIDE_DISH;
            comp.cookedTime = 4;
            comp.isStockItem = true;
            comp.stockCount = 3;
            comp.potTargetNode = this._sidePotNode;  // 辅菜 → 辅锅
            // burntTime 对辅菜无效，保留默认值即可
            canvas.addChild(node);
        }

        console.log(`[GameScene] 生成 ${mainCount} 个主菜 + ${sideCount} 个辅菜`);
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
