<script setup lang="ts">
import { RouterView } from 'vue-router'

import { clearLegacyStoredAccessKeys } from '@/composables/portalSession'

clearLegacyStoredAccessKeys()
</script>

<template>
  <RouterView />
</template>
