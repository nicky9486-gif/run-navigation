import { lazy, Suspense, type ComponentType } from 'react'
import { Route, Routes } from 'react-router-dom'
import { Home } from './pages/Home'

// 첫 화면(홈)만 바로 싣고 나머지 화면은 들어갈 때 불러온다 (첫 JS 크기 줄이기, docs/perf.md)
const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })))

const Admin = page(() => import('./pages/Admin'), 'Admin')
const Login = page(() => import('./pages/Login'), 'Login')
const Me = page(() => import('./pages/Me'), 'Me')
const NotFound = page(() => import('./pages/NotFound'), 'NotFound')
const Pace = page(() => import('./pages/Pace'), 'Pace')
const Privacy = page(() => import('./pages/Privacy'), 'Privacy')
const ForgotPassword = page(() => import('./pages/ForgotPassword'), 'ForgotPassword')
const ResetPassword = page(() => import('./pages/ResetPassword'), 'ResetPassword')
const Result = page(() => import('./pages/Result'), 'Result')
const Running = page(() => import('./pages/Running'), 'Running')
const Signup = page(() => import('./pages/Signup'), 'Signup')
const Transit = page(() => import('./pages/Transit'), 'Transit')
const RouteWalk = lazy(() => import('./pages/RouteWalk').then((m) => ({ default: m.RouteWalk })))

export function App() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/me" element={<Me />} />
        <Route path="/pace" element={<Pace />} />
        <Route path="/transit" element={<Transit />} />
        <Route path="/walk" element={<RouteWalk tab="walk" />} />
        <Route path="/run-eta" element={<RouteWalk tab="run" />} />
        <Route path="/run/:id" element={<Running />} />
        <Route path="/result/:id" element={<Result />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/forgot" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  )
}
