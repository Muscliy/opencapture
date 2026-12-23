import { createRouter, createWebHashHistory, type RouteRecordRaw, type RouterHistory } from 'vue-router'

import PortalLayout from '@/components/PortalLayout.vue'
import FlowView from '@/views/FlowView.vue'
import HomeView from '@/views/HomeView.vue'
import IssueWorkspaceView from '@/views/IssueWorkspaceView.vue'
import MissingLinkView from '@/views/MissingLinkView.vue'
import ReportDetailView from '@/views/ReportDetailView.vue'
import ReportListView from '@/views/ReportListView.vue'
import TutorialsView from '@/views/TutorialsView.vue'

export const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'missing-link',
    component: MissingLinkView,
  },
  {
    path: '/p/:projectCode',
    component: PortalLayout,
    children: [
      {
        path: '',
        name: 'portal-home',
        component: HomeView,
      },
      {
        path: 'issues',
        name: 'portal-issues',
        component: IssueWorkspaceView,
      },
      {
        path: 'requests',
        name: 'portal-requests',
        component: ReportListView,
        props: { reportType: 'request' },
      },
      {
        path: 'tutorials/series/:seriesId',
        name: 'portal-tutorial-series',
        component: TutorialsView,
      },
      {
        path: 'tutorials/:tutorialId?',
        name: 'portal-tutorials',
        component: TutorialsView,
      },
      {
        path: 'flow',
        name: 'portal-flow',
        component: FlowView,
      },
      {
        path: 'reports/:reportId',
        name: 'portal-report-detail',
        component: ReportDetailView,
        props: true,
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: MissingLinkView,
  },
]

export function createPortalRouter(history?: RouterHistory) {
  return createRouter({
    history: history ?? createWebHashHistory(),
    routes,
    scrollBehavior() {
      return { top: 0 }
    },
  })
}

const router = createPortalRouter()

export default router
