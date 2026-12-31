import {trigger} from '../src/trigger.ts'
export default {
  async scheduled(_event,env){
    console.log({attempted:await trigger(env)})
  }
}
