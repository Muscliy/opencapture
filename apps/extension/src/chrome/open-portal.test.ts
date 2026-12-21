import {it,expect,vi,afterEach} from 'vitest';
import {openPortal} from './open-portal';
afterEach(()=>vi.unstubAllGlobals());
it('opens only the packaged Vue entry in an active tab without reading legacy URL or credentials',async()=>{
 const create=vi.fn(async()=>({id:1})),get=vi.fn();vi.stubGlobal('chrome',{runtime:{getURL:(path:string)=>`chrome-extension://test/${path}`},tabs:{create},storage:{local:{get}}});
 expect(await openPortal(vi.fn())).toBe(true);expect(create).toHaveBeenCalledWith({url:'chrome-extension://test/portal/index.html',active:true});expect(get).not.toHaveBeenCalled();
});
it('reports an opening failure without an unhandled rejection',async()=>{
 vi.stubGlobal('chrome',{runtime:{getURL:()=>''},tabs:{create:vi.fn(async()=>{throw new Error('closed')})}});const error=vi.fn();expect(await openPortal(error)).toBe(false);expect(error).toHaveBeenCalledWith('无法打开门户，请重新加载扩展后重试');
});
