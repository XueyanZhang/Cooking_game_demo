import { _decorator, Component, Node, director } from 'cc';
const { ccclass, property } = _decorator;

/**
 * GameScene - 《百味小厨》主场景控制器
 *
 * 负责：
 * - 游戏全局初始化
 * - 各管理器的启动入口
 * - 后续步骤中将挂载：计时器、顾客队列、分数逻辑等
 */
@ccclass('GameScene')
export class GameScene extends Component {

    /** 关卡总时长（秒），默认 60 秒 */
    @property({ type: Number, tooltip: '关卡时长（秒）' })
    levelDuration: number = 60;

    onLoad() {
        console.log('[GameScene] onLoad - 主场景初始化开始');
        // 后续步骤中在此处初始化各管理器，例如：
        // CustomerManager.instance.init();
        // ScoreManager.instance.init();
    }

    start() {
        console.log('[GameScene] start - 游戏开始，关卡时长：', this.levelDuration, '秒');
    }

    update(deltaTime: number) {
        // 后续步骤中在此处驱动全局计时
    }
}
