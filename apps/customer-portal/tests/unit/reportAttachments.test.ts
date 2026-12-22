import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'

import { PortalApiError } from '@/api/errors'
import { portalApiKey } from '@/api/injection'
import ReportAttachments from '@/components/ReportAttachments.vue'
import { createMockPortal } from '@/mock/mockPortal'

afterEach(() => { vi.unstubAllGlobals() })

it('renders video, voice and images inline and releases URLs on unmount', async () => {
  const revoke = vi.fn()
  vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn(() => 'blob:media'); static revokeObjectURL = revoke })
  const types = ['video/webm', 'audio/webm', 'image/png', 'application/octet-stream']
  const api = { ...createMockPortal(), getReportAttachment: vi.fn(async (_project: string, _report: number, id: number) => new Blob(['fixture'], { type: types[id - 1] })) }
  const attachments = types.map((type, index) => ({ id: index + 1, name: `file-${index}`, size: 7, media_type: type }))
  const wrapper = mount(ReportAttachments, { props: { projectCode: 'test', reportId: 1, attachments }, global: { provide: { [portalApiKey as symbol]: api } } })
  await flushPromises()
  expect(wrapper.find('video').exists()).toBe(true)
  expect(wrapper.find('audio').exists()).toBe(true)
  expect(wrapper.find('img').exists()).toBe(true)
  expect(wrapper.findAll('a[download]')).toHaveLength(4)
  wrapper.unmount()
  expect(revoke).toHaveBeenCalledTimes(4)
})

it('reports an expired session without exposing a media URL', async () => {
  const api = { ...createMockPortal(), getReportAttachment: vi.fn(async () => { throw new PortalApiError('unauthorized', 'Expired') }) }
  const wrapper = mount(ReportAttachments, { props: { projectCode: 'test', reportId: 1, attachments: [{ id: 1, name: 'voice.webm', size: 7, media_type: 'audio/webm' }] }, global: { provide: { [portalApiKey as symbol]: api } } })
  await flushPromises()
  expect(wrapper.emitted('unauthorized')).toHaveLength(1)
  expect(wrapper.find('audio').exists()).toBe(false)
  wrapper.unmount()
})
