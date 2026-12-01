export const AUTH_UNAUTHORIZED_EVENT = 'auth:unauthorized';

const TAB_SCOPED_KEYS = new Set([
  'jwtToken',
  'token',
  'userEmail',
  'userName',
  'userRole',
  'driverId',
  'riderId',
  'userPhone',
  'profileCompleted',
  'driverVehicleType',
  'driverVehicleModel',
  'driverPlateNumber',
]);

export const resolveUserName = (rawName, email) => {
  const cleanName = (rawName || '').trim();
  if (cleanName && cleanName !== 'null' && cleanName !== 'undefined') {
    return cleanName;
  }
  const cleanEmail = (email || '').toLowerCase().trim();
  if (cleanEmail) {
    const prefix = cleanEmail.split('@')[0].replace(/[._-]/g, ' ');
    return prefix
      .split(' ')
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }
  return 'SafarX User';
};

export const getStorageItem = (key) => {
  try {
    const sessionVal = sessionStorage.getItem(key);
    if (sessionVal && sessionVal !== 'null' && sessionVal !== 'undefined') {
      if (key === 'userName') {
        const email = sessionStorage.getItem('userEmail') || localStorage.getItem('userEmail');
        return resolveUserName(sessionVal, email);
      }
      return sessionVal;
    }
  } catch {
    void 0;
  }

  try {
    const localVal = localStorage.getItem(key);
    if (localVal && localVal !== 'null' && localVal !== 'undefined') {
      if (key === 'userName') {
        const email = sessionStorage.getItem('userEmail') || localStorage.getItem('userEmail');
        return resolveUserName(localVal, email);
      }
      return localVal;
    }
  } catch {
    void 0;
  }

  if (key === 'userName') {
    try {
      const email = sessionStorage.getItem('userEmail') || localStorage.getItem('userEmail');
      if (email) {
        return resolveUserName(null, email);
      }
    } catch {
      return null;
    }
  }

  return null;
};

export const setStorageItem = (key, value) => {
  if (value === undefined || value === null) return;
  const strVal = String(value);

  try {
    sessionStorage.setItem(key, strVal);
  } catch {
    void 0;
  }

  try {
    localStorage.setItem(key, strVal);
  } catch {
    void 0;
  }
};

export const getRiderId = () => {
  const saved = getStorageItem('riderId');
  if (saved && saved !== 'null' && saved !== 'undefined') {
    const num = Number(saved);
    if (!isNaN(num) && num > 0) return num;
  }
  return null;
};

export const removeStorageItem = (key) => {
  try {
    sessionStorage.removeItem(key);
  } catch {
    void 0;
  }
  try {
    localStorage.removeItem(key);
  } catch {
    void 0;
  }
};

export const clearDriverVehicleCache = () => {
  const driverKeys = [
    'driverId',
    'driverVehicleType',
    'driverVehicleModel',
    'driverPlateNumber',
    'safarx_drivers_registry',
    'activeRide',
    'rideId',
    'driverActiveTrip',
  ];
  driverKeys.forEach(removeStorageItem);
};

export const extractDriverVehicleInfo = (data = {}) => {
  if (!data || typeof data !== 'object') {
    return { driverId: null, vehicleType: '', model: '', plateNumber: '' };
  }
  const v = data.vehicle && typeof data.vehicle === 'object' ? data.vehicle : {};
  const d = data.driver && typeof data.driver === 'object' ? data.driver : {};

  const rawDriverId = data.driverId ?? d.driverId ?? d.id ?? v.driverId ?? null;
  const driverId =
    rawDriverId != null && !isNaN(Number(rawDriverId)) && Number(rawDriverId) > 0
      ? Number(rawDriverId)
      : null;

  const rawModel =
    data.vehicleModelName ||
    data.vehicleModel ||
    data.model ||
    data.carModel ||
    data.bikeModel ||
    data.autoModel ||
    v.vehicleModelName ||
    v.vehicleModel ||
    v.model ||
    v.carModel ||
    v.bikeModel ||
    v.autoModel ||
    d.vehicleModelName ||
    d.vehicleModel ||
    d.model ||
    '';

  const model = typeof rawModel === 'string' ? rawModel.trim() : '';

  const rawType =
    data.vehicleType ||
    v.vehicleType ||
    d.vehicleType ||
    (data.bikeModel || v.bikeModel
      ? 'BIKE'
      : data.autoModel || v.autoModel
      ? 'AUTO'
      : data.carModel || v.carModel
      ? 'CAR'
      : '');

  const vehicleType = typeof rawType === 'string' ? rawType.trim().toUpperCase() : '';

  const rawPlate =
    data.plateNumber ||
    data.vehicleNumber ||
    v.plateNumber ||
    v.vehicleNumber ||
    d.plateNumber ||
    d.vehicleNumber ||
    '';

  const plateNumber = typeof rawPlate === 'string' ? rawPlate.trim().toUpperCase() : '';

  return { driverId, vehicleType, model, plateNumber };
};

export const parseJwt = (token) => {
  if (!token) return null;
  try {
    const base64Url = token.split('.')[1];
    if (!base64Url) return null;
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
};

export const clearAuthToken = () => {
  const keys = Array.from(
    new Set([
      ...TAB_SCOPED_KEYS,
      'safarx_drivers_registry',
      'activeRide',
      'rideId',
      'driverActiveTrip',
    ])
  );
  keys.forEach(removeStorageItem);
};

export const getAuthToken = () => {
  const token = getStorageItem('jwtToken') || getStorageItem('token');
  if (token && token !== 'null' && token !== 'undefined') {
    const clean = token.trim();
    const decoded = parseJwt(clean);
    if (decoded?.exp && typeof decoded.exp === 'number' && decoded.exp * 1000 < Date.now()) {
      clearAuthToken();
      return null;
    }
    return clean;
  }
  return null;
};

export const getUserRole = () => {
  const savedRole = getStorageItem('userRole');
  if (savedRole) return savedRole;
  const token = getAuthToken();
  if (token) {
    const decoded = parseJwt(token);
    if (decoded?.role) return decoded.role;
  }
  return 'ROLE_RIDER';
};

export const setAuthToken = (token, email = '', role = '') => {
  if (token) {
    const cleanToken = token.trim();
    setStorageItem('jwtToken', cleanToken);
    setStorageItem('token', cleanToken);
    if (!role) {
      const decoded = parseJwt(cleanToken);
      if (decoded?.role) {
        role = decoded.role;
      }
    }
  }
  if (email) {
    setStorageItem('userEmail', email.trim());
  }
  if (role) {
    setStorageItem('userRole', role.trim());
  } else if (!getStorageItem('userRole')) {
    setStorageItem('userRole', 'ROLE_RIDER');
  }
};

export const getAuthHeaders = (extraHeaders = {}) => {
  const token = getAuthToken();
  const headers = { ...extraHeaders };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
};

export const handleAuthResponse = (response) => {
  if (response && response.status === 401) {
    const hadSession = Boolean(getAuthToken());
    clearAuthToken();
    if (hadSession) {
      window.dispatchEvent(
        new CustomEvent(AUTH_UNAUTHORIZED_EVENT, {
          detail: { status: response.status },
        })
      );
    }
    return true;
  }
  return false;
};
