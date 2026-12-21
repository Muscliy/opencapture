import {it,expect,vi,afterEach} from 'vitest';
import {openSettings} from './open-settings';
afterEach(()=>vi.unstubAllGlobals());
it('creates an active normal tab without invoking the Options API',async()=>{
 const create=vi.fn(async()=>({id:1})),options=vi.fn();
 vi.stubGlobal('chrome',{tabs:{create},runtime:{getURL:(path:string)=>`chrome-extension://test/${path}`,openOptionsPage:options}});
 expect(await openSettings(vi.fn())).toBe(true);expect(create).toHaveBeenCalledWith({url:'chrome-extension://test/options.html',active:true});expect(options).not.toHaveBeenCalled();
});
it('reports a visible Chinese failure instead of rejecting the click promise',async()=>{
 vi.stubGlobal('chrome',{tabs:{create:vi.fn(async()=>{throw new Error('closed')})},runtime:{getURL:()=>''}});
 const error=vi.fn();expect(await openSettings(error)).toBe(false);expect(error).toHaveBeenCalledWith('无法打开设置，请重新加载扩展后重试');
});
