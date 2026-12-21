import type { InjectionKey, Ref } from 'vue'

export const portalWideContentKey: InjectionKey<Ref<boolean>> = Symbol('portal-wide-content')
