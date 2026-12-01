import { useState, useEffect } from 'react';
import { Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import AdminDashboard from './components/AdminDashboard';
import RiderDashboard from './components/RiderDashboard';
import DriverDashboard from './components/DriverDashboard';
import AuthModal from './components/AuthModal';
import OAuth2RedirectHandler from './components/OAuth2RedirectHandler';
import CompleteProfile from './components/CompleteProfile';
import UserProfileMenu from './components/UserProfileMenu';
import DriverOnboardingModal from './components/DriverOnboardingModal';
import ThemeToggle from './components/ThemeToggle';
import apiClient from './utils/apiClient';
import wsService from './utils/websocket';
import { getAuthToken, clearAuthToken, parseJwt, getUserRole, getStorageItem, setStorageItem, resolveUserName, extractDriverVehicleInfo, AUTH_UNAUTHORIZED_EVENT } from './utils/auth';

function App() {
  const location = useLocation();
  const navigate = useNavigate();

  const [token, setToken] = useState(() => getAuthToken());
  const [userEmail, setUserEmail] = useState(() => getStorageItem('userEmail') || '');
  const [userName, setUserName] = useState(() => {
    const email = getStorageItem('userEmail');
    return resolveUserName(getStorageItem('userName'), email);
  });
  const [userRole, setUserRole] = useState(() => getUserRole());

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');
  const [authAlertNotice, setAuthAlertNotice] = useState('');
  const [sessionExpired, setSessionExpired] = useState(false);

  const [isDriverOnboardingOpen, setIsDriverOnboardingOpen] = useState(false);

  const [viewMode, setViewMode] = useState(() => {
    const t = getAuthToken();
    const r = getUserRole();
    if (t && r === 'ROLE_ADMIN') {
      return 'admin';
    }
    if (t && r === 'ROLE_DRIVER') {
      return 'driver';
    }
    return 'rider';
  });

  const [openHistoryTrigger, setOpenHistoryTrigger] = useState(0);
  const [resetHomeTrigger, setResetHomeTrigger] = useState(0);

  const handleBrandClick = () => {
    setIsAuthModalOpen(false);
    setIsDriverOnboardingOpen(false);
    setSessionExpired(false);
    setViewMode('rider');
    navigate('/', { replace: true });
    setResetHomeTrigger((prev) => prev + 1);
  };

  useEffect(() => {
    const handleProfileUpdate = (e) => {
      if (e.detail?.name) {
        setUserName(e.detail.name);
      }
    };
    window.addEventListener('safarx:profile-updated', handleProfileUpdate);
    window.addEventListener('auth:user_updated', handleProfileUpdate);
    return () => {
      window.removeEventListener('safarx:profile-updated', handleProfileUpdate);
      window.removeEventListener('auth:user_updated', handleProfileUpdate);
    };
  }, []);

  useEffect(() => {
    if (token) {
      const decoded = parseJwt(token);
      if (decoded?.exp && decoded.exp * 1000 < Date.now()) {
        clearAuthToken();
        setToken(null);
        setUserEmail('');
        setUserRole('ROLE_RIDER');
        setViewMode('rider');
      } else {
        if (decoded?.sub && !userEmail) {
          setUserEmail(decoded.sub);
        }
        if (decoded?.role) {
          setUserRole(decoded.role);
          if (decoded.role === 'ROLE_ADMIN') {
            setViewMode('admin');
          } else if (decoded.role === 'ROLE_DRIVER') {
            setViewMode('driver');
          } else {
            setViewMode('rider');
          }
        }

        apiClient
          .get('/api/auth/me', { silentAuth: true })
          .then((res) => {
            const profile = res.data;
            if (profile) {
              const effectiveEmail = profile.email || userEmail;
              if (effectiveEmail) setUserEmail(effectiveEmail);
              const effectiveName = profile.name && profile.name.trim() && profile.name.trim() !== 'null'
                ? profile.name.trim()
                : resolveUserName(getStorageItem('userName'), effectiveEmail);
              setUserName(effectiveName);
              setStorageItem('userName', effectiveName);

              if (profile.riderId) {
                setStorageItem('riderId', String(profile.riderId));
              } else if (profile.role === 'ROLE_RIDER' || (!profile.role && userRole === 'ROLE_RIDER')) {
                apiClient
                  .post(
                    '/api/auth/complete-profile',
                    { role: 'ROLE_RIDER', name: effectiveName, phone: '' },
                    { silentAuth: true }
                  )
                  .then(() => apiClient.get('/api/auth/me', { silentAuth: true }))
                  .then((retry) => {
                    if (retry.data?.riderId) {
                      setStorageItem('riderId', String(retry.data.riderId));
                    }
                  })
                  .catch(() => {});
              }
              const parsedVehicle = extractDriverVehicleInfo(profile);
              if (parsedVehicle.driverId) {
                setStorageItem('driverId', String(parsedVehicle.driverId));
              }
              if (parsedVehicle.vehicleType) {
                setStorageItem('driverVehicleType', parsedVehicle.vehicleType);
              }
              if (parsedVehicle.model) {
                setStorageItem('driverVehicleModel', parsedVehicle.model);
              }
              if (parsedVehicle.plateNumber) {
                setStorageItem('driverPlateNumber', parsedVehicle.plateNumber);
              }
              if (profile.role) {
                setUserRole(profile.role);
                setStorageItem('userRole', profile.role);
                if (profile.role === 'ROLE_ADMIN') setViewMode('admin');
                else if (profile.role === 'ROLE_DRIVER') setViewMode('driver');
                else setViewMode('rider');
              }
            }
          })
          .catch((err) => {
            if (err?.response?.status === 401) {
              clearAuthToken();
              setToken(null);
              setUserEmail('');
              setUserName('');
              setUserRole('ROLE_RIDER');
              setViewMode('rider');
            }
            console.debug('[App] Background profile sync:', err?.response?.status || err?.message);
          });
      }
    }

    const handleUnauthorized = () => {
      clearAuthToken();
      setToken(null);
      setUserEmail('');
      setUserRole('ROLE_RIDER');
      setViewMode('rider');
      setSessionExpired(true);
      setAuthModalMode('login');
      setAuthAlertNotice('Session expired or unauthorized. Please sign in again.');
      setIsAuthModalOpen(true);
    };

    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);

    const handleUserUpdated = (e) => {
      const newName = e.detail?.name || e.detail?.userName || getStorageItem('userName');
      if (newName) {
        setUserName(newName);
      }
    };
    window.addEventListener('auth:user_updated', handleUserUpdated);

    return () => {
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
      window.removeEventListener('auth:user_updated', handleUserUpdated);
    };
  }, [token]);

  useEffect(() => {
    if (location.pathname === '/login' && token) {
      navigate('/', { replace: true });
    }
  }, [location.pathname, token, navigate]);

  useEffect(() => {
    const protectedPaths = ['/dashboard', '/driver', '/admin'];
    if (!token && !getAuthToken() && protectedPaths.includes(location.pathname)) {
      navigate('/login', { replace: true });
      return;
    }

    const params = new URLSearchParams(location.search);
    const oauthError = params.get('error');
    const hasExpiredParam = params.has('sessionExpired') || params.has('expired');

    if (hasExpiredParam && location.pathname === '/login') {
      params.delete('sessionExpired');
      params.delete('expired');
      const remaining = params.toString();
      navigate(remaining ? `/login?${remaining}` : '/login', { replace: true });
    }

    if ((location.pathname === '/login' || oauthError) && !token) {
      setAuthModalMode('login');
      setSessionExpired(false);
      if (oauthError === 'unverified_email') {
        setAuthAlertNotice('Your Google account email is not verified. Please verify it or sign up with email & password.');
      } else if (oauthError === 'oauth_failed') {
        setAuthAlertNotice('Google sign-in failed. Please try again.');
      } else if (oauthError === 'account_exists_use_password') {
        setAuthAlertNotice('⚠️ This email is registered with password. Please enter your password to sign in.');
      } else if (oauthError) {
        setAuthAlertNotice(`Notice: ${oauthError.replace(/_/g, ' ')}`);
      } else {
        setAuthAlertNotice('');
      }
      setIsAuthModalOpen(true);
    }
  }, [location.pathname, location.search, token, navigate]);

  useEffect(() => {
    const currentToken = getAuthToken();
    if (currentToken && currentToken !== token) {
      setToken(currentToken);
      const email = getStorageItem('userEmail') || '';
      setUserEmail(email);
      setUserName(getStorageItem('userName') || '');
      const role = getUserRole();
      setUserRole(role);
      if (role === 'ROLE_ADMIN') {
        setViewMode('admin');
      } else if (role === 'ROLE_DRIVER') {
        setViewMode('driver');
      } else {
        setViewMode('rider');
      }
    } else {
      setUserName(getStorageItem('userName') || '');
    }
  }, [location.pathname, token]);

  const openAuth = (mode = 'login', notice = '') => {
    setAuthModalMode(mode);
    setAuthAlertNotice(notice);
    setSessionExpired(false);
    setIsAuthModalOpen(true);
  };

  const handleCloseAuthModal = () => {
    setIsAuthModalOpen(false);
    setSessionExpired(false);
    setAuthAlertNotice('');
    if (location.pathname === '/login') {
      navigate('/', { replace: true });
    }
  };

  const handleLoginSuccess = (newToken, email, explicitRole) => {
    setSessionExpired(false);
    setAuthAlertNotice('');
    setToken(newToken);
    setUserEmail(email);
    const resolvedName = resolveUserName(getStorageItem('userName'), email);
    setUserName(resolvedName);
    setStorageItem('userName', resolvedName);

    const decoded = parseJwt(newToken);
    const detectedRole =
      explicitRole ||
      decoded?.role ||
      (email.toLowerCase().includes('admin') ? 'ROLE_ADMIN' : 'ROLE_RIDER');

    setUserRole(detectedRole);
    setStorageItem('userRole', detectedRole);

    if (detectedRole === 'ROLE_ADMIN') {
      setViewMode('admin');
    } else if (detectedRole === 'ROLE_DRIVER') {
      setViewMode('driver');
    } else {
      setViewMode('rider');
    }
    setIsAuthModalOpen(false);
    if (location.pathname === '/login') {
      navigate('/', { replace: true });
    }
  };

  const handleDriverOnboardingSuccess = (newToken, email, driverId) => {
    setSessionExpired(false);
    setAuthAlertNotice('');
    setToken(newToken);
    setUserEmail(email);
    const resolvedName = resolveUserName(getStorageItem('userName'), email);
    setUserName(resolvedName);
    setStorageItem('userName', resolvedName);
    setUserRole('ROLE_DRIVER');
    setStorageItem('userRole', 'ROLE_DRIVER');
    if (driverId) {
      setStorageItem('driverId', String(driverId));
    }
    setViewMode('driver');
    setIsDriverOnboardingOpen(false);
    if (location.pathname === '/login') {
      navigate('/', { replace: true });
    }
  };

  const handleLogout = () => {
    try {
      wsService.disconnect();
    } catch {
      void 0;
    }
    clearAuthToken();
    setToken(null);
    setUserEmail('');
    setUserName('');
    setUserRole('ROLE_RIDER');
    setViewMode('rider');
    setSessionExpired(false);
    setAuthAlertNotice('');
    navigate('/login');
  };

  return (
    <Routes>
      
      <Route path="/oauth2/redirect" element={<OAuth2RedirectHandler />} />

      
      <Route
        path="/complete-profile"
        element={
          <CompleteProfile
            onProfileCompleted={(newRole) => {
              setUserRole(newRole);
              if (newRole === 'ROLE_ADMIN') setViewMode('admin');
              else if (newRole === 'ROLE_DRIVER') setViewMode('driver');
              else setViewMode('rider');
              navigate('/dashboard');
            }}
          />
        }
      />

      
      <Route
        path="*"
        element={
          <div className={`min-h-screen flex flex-col justify-between transition-colors duration-200 ${viewMode === 'admin' ? 'bg-[#0a0706] text-neutral-100' : 'bg-[#FFF5F7] dark:bg-[#0b0f19] text-[#1F1218] dark:text-neutral-100'}`}>
      
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-black text-[#1F1218] dark:text-white px-4 sm:px-8 py-3 flex items-center justify-between border-b border-[#F3D1DC] dark:border-neutral-900 shadow-sm backdrop-blur-md print:hidden">
        
        
        <div className="flex items-center gap-6 md:gap-8">
          <div
            onClick={handleBrandClick}
            className="flex items-center gap-1 cursor-pointer select-none group"
            title="Return to SafarX Homepage"
          >
            <span className="text-2xl font-black tracking-tight text-[#1F1218] dark:text-white group-hover:text-[#E11D48] dark:group-hover:text-neutral-200 transition-colors">Safar</span>
            <span className="text-2xl font-black tracking-tight text-[#E11D48] dark:text-[#d4af37] group-hover:brightness-125 transition-all">X</span>
          </div>

          
          {token && userRole === 'ROLE_ADMIN' && (
            <div className="flex items-center p-0.5 bg-neutral-900 rounded-full border border-[#d4af37]/40 text-xs">
              <button
                onClick={() => setViewMode('admin')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold transition-all ${
                  viewMode === 'admin'
                    ? 'bg-[#d4af37] text-black shadow'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                <span>🛡️</span>
                <span>Admin Console</span>
              </button>
              <button
                onClick={() => setViewMode('rider')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold transition-all ${
                  viewMode === 'rider'
                    ? 'bg-white text-black shadow'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                <span>👁️</span>
                <span className="hidden sm:inline">Preview Client</span>
              </button>
            </div>
          )}
        </div>

        
        <div className="flex items-center gap-2 sm:gap-4 text-xs font-semibold">
          
          
          {token && viewMode === 'rider' && (
            <button
              onClick={() => setOpenHistoryTrigger((prev) => prev + 1)}
              className="text-[#664D58] hover:text-[#1F1218] hover:bg-[#FCE7EE] dark:text-neutral-300 dark:hover:text-white dark:hover:bg-neutral-900 px-3 py-1.5 rounded-full transition-colors font-semibold"
            >
              My Trips
            </button>
          )}

          <ThemeToggle />

          {!token ? (
            <div className="flex items-center gap-2 sm:gap-3">
              
              <button
                type="button"
                onClick={() => setIsDriverOnboardingOpen(true)}
                className="flex items-center gap-2 px-3 sm:px-3.5 py-1.5 rounded-full text-[#9F1239] dark:text-white bg-[#FCE7EE] hover:bg-[#FAD4E1] dark:bg-neutral-900 dark:hover:bg-neutral-800 border border-[#F4B8CA] dark:border-neutral-700/80 hover:border-[#E11D48] dark:hover:border-[#d4af37]/80 font-bold transition-all shadow-sm active:scale-95 whitespace-nowrap cursor-pointer group"
                title="Register your vehicle and drive with SafarX"
              >
                <div className="w-5 h-4 rounded-md overflow-hidden bg-white/40 dark:bg-white/10 flex items-center justify-center shrink-0 border border-[#F4B8CA] dark:border-neutral-700/60 group-hover:border-[#E11D48] dark:group-hover:border-[#d4af37]/80 transition-colors">
                  <img
                    src="/vehicle_car.jpg"
                    alt="SafarX 3D Car"
                    className="w-full h-full object-contain"
                  />
                </div>
                <span className="text-xs font-bold text-[#9F1239] dark:text-neutral-200 group-hover:text-[#E11D48] dark:group-hover:text-white transition-colors">
                  Drive with SafarX
                </span>
              </button>

              
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="text-[#1F1218] hover:text-[#E11D48] dark:text-white dark:hover:text-neutral-300 font-bold px-2 sm:px-3 py-1.5 transition-colors cursor-pointer"
              >
                Log in
              </button>

              
              <button
                type="button"
                onClick={() => openAuth('register')}
                className="bg-[#E11D48] hover:bg-[#BE123C] text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-black font-extrabold px-3.5 sm:px-4 py-2 rounded-full transition-all shadow-sm hover:shadow active:scale-95 whitespace-nowrap cursor-pointer"
              >
                Sign up
              </button>
            </div>
          ) : (
            <UserProfileMenu
              userEmail={userEmail}
              userName={userName}
              userRole={userRole}
              onUserNameChange={setUserName}
              onManageAccount={() => navigate('/complete-profile')}
              onSignOut={handleLogout}
            />
          )}

        </div>

      </header>

      
      {token && userRole === 'ROLE_ADMIN' && viewMode === 'rider' && (
        <div className="bg-[#d4af37] text-black text-xs font-bold px-4 sm:px-8 py-2 flex items-center justify-between shadow-md">
          <div className="flex items-center gap-2">
            <span>🛡️</span>
            <span>Admin Preview Mode: You are previewing the consumer Rider experience.</span>
          </div>
          <button
            onClick={() => setViewMode('admin')}
            className="bg-black hover:bg-neutral-800 text-white px-3 py-1 rounded-full text-xs font-extrabold transition-all shadow"
          >
            Return to Admin Console →
          </button>
        </div>
      )}

      
      <main className="flex-1">
        {viewMode === 'driver' ? (
          <DriverDashboard
            key={userEmail || token || 'driver'}
            token={token}
            userEmail={userEmail}
          />
        ) : viewMode === 'admin' ? (
          <AdminDashboard
            token={token}
            userEmail={userEmail}
            onOpenAuth={openAuth}
          />
        ) : (
          <RiderDashboard
            token={token}
            userEmail={userEmail}
            userName={userName}
            onOpenAuth={openAuth}
            openHistoryTrigger={openHistoryTrigger}
            resetHomeTrigger={resetHomeTrigger}
          />
        )}
      </main>

      <footer className={`w-full py-4 text-center text-xs border-t font-medium print:hidden transition-colors duration-200 ${viewMode === 'admin' ? 'bg-[#0a0706] text-neutral-500 border-neutral-900' : 'bg-[#FFF9FA] dark:bg-[#0b0f19] text-[#664D58] dark:text-neutral-400 border-[#F3D1DC] dark:border-neutral-800'}`}>
        © 2026 SafarX | By Himanshu Kumar
      </footer>

      <AuthModal
        isOpen={isAuthModalOpen}
        initialMode={authModalMode}
        onClose={handleCloseAuthModal}
        onLoginSuccess={handleLoginSuccess}
        sessionExpired={sessionExpired}
        alertNotice={authAlertNotice}
        onSwitchToDriverOnboard={() => {
          setIsAuthModalOpen(false);
          setSessionExpired(false);
          setAuthAlertNotice('');
          setIsDriverOnboardingOpen(true);
        }}
      />

      
      <DriverOnboardingModal
        isOpen={isDriverOnboardingOpen}
        onClose={() => setIsDriverOnboardingOpen(false)}
        onSuccess={handleDriverOnboardingSuccess}
        onSwitchToLogin={() => {
          setIsDriverOnboardingOpen(false);
          openAuth('login');
        }}
      />

    </div>
        }
      />
    </Routes>
  );
}

export default App;
