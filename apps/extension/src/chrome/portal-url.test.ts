import {it,expect} from 'vitest';
import {portalUrl} from './portal-url';
it('supports empty legacy values and absolute HTTP(S), including loopback',()=>{
 for(const value of [undefined,'','  '])expect(portalUrl(value)).toBe('');
 for(const value of ['https://example.test/path?q=1#section','http://localhost:9000/portal','http://127.0.0.1:9000/','http://[::1]:9000/'])expect(portalUrl(value)).toBe(value);
});
it('rejects unsafe schemes, relative URLs and malformed ports',()=>{for(const value of ['javascript:alert(1)','file:///tmp/a','ftp://example.test','/portal','example.test','https:example.test','http://localhost:bad/',{}])expect(portalUrl(value)).toBeNull()});
