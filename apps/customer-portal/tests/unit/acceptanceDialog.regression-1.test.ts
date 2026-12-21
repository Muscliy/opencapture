// Regression: ISSUE-002 — acceptance dialog does not trap or restore keyboard focus
// Regression: ISSUE-003 — stale server error remains while editing acceptor name
// Found by /qa on 2026-12-21
// Report: .gstack/qa-reports/run-20261221T053346Z/qa-report-127.0.0.1-2026-12-21.md
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'

import AcceptanceDialog from '@/components/AcceptanceDialog.vue'

function pressKey(key: string, options: KeyboardEventInit = {}): void {
  window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }))
}

describe('AcceptanceDialog regression', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    document.body.style.overflow = ''
  })

  it('ISSUE-002 打开时聚焦输入框，Tab/Shift+Tab 不离开弹窗，关闭后恢复焦点', async () => {
    const Host = defineComponent({
      components: { AcceptanceDialog },
      setup() {
        const open = ref(false)
        return { open }
      },
      template: `
        <div>
          <button id="opener" type="button" @click="open = true">验收通过</button>
          <AcceptanceDialog :open="open" :loading="false" :error="null" @close="open = false" @confirm="() => {}" />
        </div>
      `,
    })
    const wrapper = mount(Host, { attachTo: document.body })
    const opener = wrapper.find('#opener').element as HTMLButtonElement
    opener.focus()
    await wrapper.find('#opener').trigger('click')
    await nextTick()
    await nextTick()

    const dialog = wrapper.find('[role="dialog"]')
    expect(dialog.exists()).toBe(true)
    const input = wrapper.find('#acceptor-name').element as HTMLInputElement
    expect(document.activeElement).toBe(input)
    expect(document.body.style.overflow).toBe('hidden')

    const dialogButtons = dialog.findAll('button')
    const closeButton = dialogButtons.find((button) => button.attributes('aria-label') === '关闭')
    const cancelButton = dialogButtons.find((button) => button.text() === '取消')
    const confirmButton = dialogButtons.find((button) => button.text() === '确认验收通过')
    expect(closeButton).toBeDefined()
    expect(cancelButton).toBeDefined()
    expect(confirmButton).toBeDefined()

    ;(confirmButton!.element as HTMLButtonElement).focus()
    pressKey('Tab')
    expect(document.activeElement).toBe(closeButton!.element)

    ;(closeButton!.element as HTMLButtonElement).focus()
    pressKey('Tab', { shiftKey: true })
    expect(document.activeElement).toBe(confirmButton!.element)

    pressKey('Escape')
    await nextTick()
    await nextTick()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(document.activeElement).toBe(opener)
    expect(document.body.style.overflow).toBe('')
    wrapper.unmount()
  })

  it('ISSUE-002 验收成功移除触发按钮后，焦点回到主内容区而不是页面 body', async () => {
    const Host = defineComponent({
      components: { AcceptanceDialog },
      setup() {
        const open = ref(false)
        const showOpener = ref(true)
        function confirm() {
          showOpener.value = false
          open.value = false
        }
        return { open, showOpener, confirm }
      },
      template: `
        <main tabindex="-1">
          <button v-if="showOpener" id="opener" type="button" @click="open = true">验收通过</button>
          <AcceptanceDialog :open="open" :loading="false" :error="null" @close="open = false" @confirm="confirm" />
        </main>
      `,
    })
    const wrapper = mount(Host, { attachTo: document.body })
    ;(wrapper.find('#opener').element as HTMLButtonElement).focus()
    await wrapper.find('#opener').trigger('click')
    await nextTick()
    await nextTick()
    await wrapper.find('#acceptor-name').setValue('张三')
    await wrapper.find('.dialog-body').trigger('submit')
    await nextTick()
    await nextTick()

    const main = wrapper.find('main').element as HTMLElement
    expect(wrapper.find('#opener').exists()).toBe(false)
    expect(document.activeElement).toBe(main)
    wrapper.unmount()
  })

  it('ISSUE-003 编辑验收人姓名时通知父组件清除服务端错误', async () => {
    const wrapper = mount(AcceptanceDialog, {
      props: { open: true, loading: false, error: '验收人姓名不符合要求，请检查后重试。' },
      attachTo: document.body,
    })
    await nextTick()
    await wrapper.find('#acceptor-name').setValue('李四')
    expect(wrapper.emitted('clear-error')).toHaveLength(1)
    wrapper.unmount()
  })
})
