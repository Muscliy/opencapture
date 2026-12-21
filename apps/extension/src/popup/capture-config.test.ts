import { describe,it,expect } from 'vitest';
import { missingCaptureField } from './capture-config';
const valid={server:'https://example.test',projectCode:'project-1',reporterName:'操作员'};
describe('capture configuration gate',()=>{
 it('accepts complete local settings without networking',()=>{expect(missingCaptureField(valid,'temporary-key')).toBeNull()});
 it('identifies every missing field and missing session authorization',()=>{
  for(const field of Object.keys(valid)){const settings:Record<string,unknown>={...valid};delete settings[field];expect(missingCaptureField(settings,'temporary-key')).toBe(field)}
  expect(missingCaptureField(valid,' ')).toBe('token');
 });
 it('rejects malformed addresses and project codes',()=>{
  expect(missingCaptureField({...valid,server:'http://remote.example'},'key')).toBe('server');
  expect(missingCaptureField({...valid,projectCode:'../project'},'key')).toBe('projectCode');
 });
 it('retains localhost support and enforces service text limits',()=>{
  expect(missingCaptureField({...valid,server:'http://127.0.0.1:18898'},'key')).toBeNull();
  expect(missingCaptureField({...valid,reporterName:'x'.repeat(257)},'key')).toBe('reporterName');
 });
});
