import { Route, Routes } from 'react-router-dom'
import { Admin } from './pages/Admin'
import { Home } from './pages/Home'
import { Login } from './pages/Login'
import { Me } from './pages/Me'
import { NotFound } from './pages/NotFound'
import { Pace } from './pages/Pace'
import { Result } from './pages/Result'
import { RouteWalk } from './pages/RouteWalk'
import { Running } from './pages/Running'
import { Signup } from './pages/Signup'
import { Transit } from './pages/Transit'

export function App() {
  return (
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
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
