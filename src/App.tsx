import { Route, Routes } from 'react-router-dom'
import { Home } from './pages/Home'
import { Login } from './pages/Login'
import { Me } from './pages/Me'
import { NotFound } from './pages/NotFound'
import { Pace } from './pages/Pace'
import { Signup } from './pages/Signup'

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/me" element={<Me />} />
      <Route path="/pace" element={<Pace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
