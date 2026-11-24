import { BackHeader } from '../components/BackHeader'
import { ContactLink } from '../components/ContactLink'
import styles from '../styles/Auth.module.css'

// 시행일과 문의처. 내용이 바뀌면 시행일을 함께 고친다
const EFFECTIVE = '2026-11-12'
const CONTACT = 'nicky9486@gmail.com'

export function Privacy() {
  return (
    <div className={styles.page}>
      <title>개인정보처리방침 · Run-Navigation</title>
      <link rel="canonical" href="https://run-navigation.vercel.app/privacy" />
      <BackHeader />
      <main className={styles.main}>
        <article className={styles.doc}>
          <h1 className={styles.title}>개인정보처리방침</h1>
          <p className={styles.cardText}>
            시행일 <time dateTime={EFFECTIVE}>{EFFECTIVE}</time> · Run-Navigation(이하 "서비스")은 아주대학교 실전웹서비스개발 수업 프로젝트로 운영돼요.
          </p>

          <section>
            <h2>1. 수집하는 정보와 목적</h2>
            <table>
              <thead>
                <tr>
                  <th scope="col">항목</th>
                  <th scope="col">목적</th>
                  <th scope="col">언제</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>임의 사용자 ID</td>
                  <td>로그인 없이 쓸 때 기록 구분</td>
                  <td>처음 접속할 때 자동</td>
                </tr>
                <tr>
                  <td>이메일 (필수)</td>
                  <td>회원 식별, 같은 사람의 카카오·구글 계정 연결</td>
                  <td>회원가입·소셜 로그인</td>
                </tr>
                <tr>
                  <td>닉네임</td>
                  <td>화면 표시</td>
                  <td>소셜 로그인</td>
                </tr>
                <tr>
                  <td>러닝 페이스, 성별·출생연도 (선택)</td>
                  <td>뛰어서 걸리는 시간 계산</td>
                  <td>직접 입력할 때</td>
                </tr>
                <tr>
                  <td>목적지 이름·좌표, 검색 시각</td>
                  <td>최근 검색, 서비스 개선 통계</td>
                  <td>길찾기할 때</td>
                </tr>
                <tr>
                  <td>추천 결과, 뛰기 시작·도착 시각, 탑승 여부</td>
                  <td>추천 정확도(탑승 성공률·예측 오차) 측정</td>
                  <td>뛰기·결과 보고할 때</td>
                </tr>
              </tbody>
            </table>
            <p>
              <strong>현재 위치와 출발지 좌표는 저장하지 않아요.</strong> 경로를 계산하는 동안에만 쓰고 버려요. 비밀번호는 인증 서비스(Supabase)가 암호화해서
              보관하고 서비스 운영자도 볼 수 없어요.
            </p>
          </section>

          <section>
            <h2>2. 보관 기간</h2>
            <p>로그인하지 않고 쓴 임의 사용자 ID와 그 페이스 정보는 만든 지 30일이 지나면 매일 자동으로 삭제해요.</p>
            <p>회원 탈퇴를 요청하면 계정과 이메일, 닉네임, 페이스·성별·출생연도를 지체 없이 삭제해요.</p>
            <p>검색·추천·탑승 기록은 통계를 위해 남기되, 사용자와의 연결(사용자 ID)을 끊어 누구의 기록인지 알 수 없게 해요.</p>
          </section>

          <section>
            <h2>3. 처리를 맡기는 곳</h2>
            <ul>
              <li>Supabase: 회원 인증과 데이터베이스</li>
              <li>Vercel: 웹사이트 호스팅</li>
              <li>카카오: 지도·장소 검색·경로 계산, 카카오 로그인</li>
              <li>Google: 구글 로그인</li>
              <li>Cloudflare: 자동 가입 방지(Turnstile)</li>
            </ul>
            <p>경기도 버스 정보 API에는 정류장 번호만 보내고 개인정보는 보내지 않아요.</p>
          </section>

          <section>
            <h2>4. 이용자의 권리</h2>
            <p>내 정보의 열람, 수정, 삭제, 처리 정지를 요청할 수 있어요. 페이스는 내 정보 화면에서 직접 고칠 수 있고, 그 밖의 요청은 아래 문의처로 보내 주세요.</p>
          </section>

          <section>
            <h2>5. 문의</h2>
            <p>
              개인정보 보호 책임자: 김민규 · <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
            </p>
            <p>
              카카오톡 채널로도 문의할 수 있어요. <ContactLink />
            </p>
          </section>
        </article>
      </main>
    </div>
  )
}
