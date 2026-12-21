import {it,expect} from 'vitest';
import {captureMode,captureAction} from './capture-mode';
it('defaults missing, invalid and legacy values to visible area',()=>{for(const value of [undefined,null,'','captureFullPage',{},true]){expect(captureMode(value)).toBe('visible');expect(captureAction(value)).toBe('captureVisible')}});
it('uses only explicitly saved supported modes',()=>{expect(captureAction('full')).toBe('captureFullPage');expect(captureAction('visible')).toBe('captureVisible');expect(captureAction('selected')).toBe('captureSelectedArea')});
