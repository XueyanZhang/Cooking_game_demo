import { _decorator, Component, Node } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('helloworld')
export class helloworld extends Component {
    start() {
        console.info('Hello world');

    }

    update(deltaTime: number) {
        
    }
}

