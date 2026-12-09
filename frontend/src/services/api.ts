export type UserProfile = {
  id: string;
  username: string;
  role: 'PLAYER' | 'ADMIN' | 'SUPER_ADMIN';
  status: 'ACTIVE' | 'SUSPENDED';
  walletBalance: number;
  stats: { gamesPlayed: number; wins: number; totalPrize: number };
  tournamentPoints: number;
  tournamentWins: number;
};

export type RoomInfo = {
  id: string;
  stake: number;
  status: 'WAITING' | 'COUNTDOWN' | 'PLAYING' | 'ENDED';
  countdownSeconds: number;
  countdownEndsAt?: string;
  players: number;
  prizePool: number;
  roundNumber: number;
  takenCards: number[];
  calledNumbers: number[];
  currentNumber: number | null;
  winners: { userId: string; username: string; cardNumber: number; payout: number }[];
};

export type GameEntry = {
  _id: string;
  roomId: string;
  roundNumber: number;
  userId: string;
  username: string;
  cardNumbers: number[];
  boardsData: { cardNumber: number; board: (number | null)[][] }[];
  markedCells: { cardNumber: number; numbers: number[] }[];
  autoMode: boolean;
  status: 'ACTIVE' | 'DISQUALIFIED' | 'WON' | 'FINISHED';
  payout: number;
};

export type AdminTransaction = {
  id: string;
  username: string;
  type: 'STAKE' | 'PAYOUT' | 'DEPOSIT' | 'WITHDRAWAL' | 'REFUND';
  amount: number;
  description: string;
  createdAt: string;
};

export type AdminDashboard = {
  finance: {
    totalDeposits: number;
    totalWithdrawals: number;
    netHouseProfit: number;
    pendingPayouts: number;
  };
  rooms: RoomInfo[];
  activity: { hour: string; players: number; revenue: number }[];
  systemHealth: {
    cpuPercent: number;
    memoryPercent: number;
    databaseLatencyMs: number;
    databaseStatus: 'CONNECTED';
    paymentGatewayStatus: 'NOT_INTEGRATED';
  };
  alerts: { pendingDepositVerifications: number; openFraudAlerts: number };
  recentTransactions: AdminTransaction[];
  controls: {
    botsAvailable: boolean;
    botParticipation: 'DISABLED';
    winRateAlertThreshold: number;
    minimumGamesForWinRateAlert: number;
  };
};

export type AdminUser = {
  id: string;
  username: string;
  telegramId: string;
  walletBalance: number;
  status: 'ACTIVE' | 'SUSPENDED';
  stats: { gamesPlayed: number; wins: number; totalPrize: number };
  createdAt: string;
};

export type AdminPaymentRequest = {
  id: string;
  username: string;
  telegramId: string;
  type: 'DEPOSIT' | 'WITHDRAWAL';
  amount: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  providerReference: string;
  payoutDestination: string;
  settlementReference: string;
  reviewNote: string;
  createdAt: string;
  reviewedAt?: string;
};

export type AdminAlert = {
  id: string;
  category: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  message: string;
  username: string;
  telegramId: string;
  status: 'OPEN' | 'REVIEWED' | 'RESOLVED';
  createdAt: string;
};

export type AdminAuditLog = {
  id: string;
  actor: string;
  action: string;
  targetType: string;
  targetId: string;
  details: Record<string, unknown>;
  createdAt: string;
};

export type AdminFairnessPlayer = {
  id: string;
  username: string;
  telegramId: string;
  gamesPlayed: number;
  wins: number;
  winRate: number;
};

export type PlayerNotification = {
  id: string;
  title: string;
  content: string;
  audience: 'ALL_PLAYERS' | 'ACTIVE_PLAYERS';
  publishedAt: string;
  readAt?: string;
};

const configuredApiUrl = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000').trim().replace(/\/+$/, '');
const apiUrl = `${configuredApiUrl.replace(/\/api$/i, '')}/api`;
const demoUsername = process.env.EXPO_PUBLIC_DEMO_USERNAME || 'amanuel_demo';
const demoTelegramId = process.env.EXPO_PUBLIC_DEMO_TELEGRAM_ID || '10001';
let token: string | null = null;
let sessionRequest: Promise<void> | null = null;

async function ensureSession() {
  if (token) return;
  if (!sessionRequest) {
    sessionRequest = fetch(`${apiUrl}/auth/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: demoUsername, telegramId: demoTelegramId }),
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Unable to sign in.');
        token = result.token;
      })
      .finally(() => {
        sessionRequest = null;
      });
  }
  await sessionRequest;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  await ensureSession();
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${apiUrl}${path}`, {
    ...options,
    headers,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The server request failed.');
  return result as T;
}

export async function getCurrentUser() {
  return apiRequest<{ user: UserProfile }>('/me');
}

export function getPlayerNotifications() {
  return apiRequest<{ notifications: PlayerNotification[] }>('/notifications/mine');
}

export function markPlayerNotificationRead(notificationId: string) {
  return apiRequest<{ id: string; readAt: string }>(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
    { method: 'PATCH' },
  );
}

export async function signInAsSuperAdmin(accessKey: string) {
  const response = await fetch(`${apiUrl}/auth/super-admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accessKey }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Unable to sign in as super admin.');
  token = result.token;
  return result.user as UserProfile;
}

export function clearSession() {
  token = null;
  sessionRequest = null;
}

export function getAdminDashboard() {
  return apiRequest<AdminDashboard>('/admin/dashboard');
}

export function getAdminRooms() {
  return apiRequest<{ rooms: RoomInfo[] }>('/admin/rooms');
}

export function updateRoomStake(roomId: string, stake: number) {
  return apiRequest<{ room: RoomInfo }>(`/admin/rooms/${encodeURIComponent(roomId)}/stake`, {
    method: 'PATCH',
    body: JSON.stringify({ stake }),
  });
}

export function getAdminUsers(search = '') {
  return apiRequest<{ users: AdminUser[]; page: number; limit: number; total: number }>(
    `/admin/users?search=${encodeURIComponent(search)}`,
  );
}

export function getAdminUserDetails(userId: string) {
  return apiRequest<{
    user: AdminUser;
    transactions: { id: string; type: AdminTransaction['type']; amount: number; description: string; createdAt: string }[];
  }>(`/admin/users/${encodeURIComponent(userId)}`);
}

export function updateUserStatus(userId: string, status: AdminUser['status']) {
  return apiRequest<{ user: Pick<AdminUser, 'id' | 'username' | 'status'> }>(
    `/admin/users/${encodeURIComponent(userId)}/status`,
    { method: 'PATCH', body: JSON.stringify({ status }) },
  );
}

export function getAdminPayments() {
  return apiRequest<{ requests: AdminPaymentRequest[] }>('/admin/payments');
}

export function reviewPayment(
  paymentId: string,
  status: 'APPROVED' | 'REJECTED',
  reviewNote = '',
  settlementReference = '',
) {
  return apiRequest<{ request: { id: string; status: AdminPaymentRequest['status'] } }>(
    `/admin/payments/${encodeURIComponent(paymentId)}/review`,
    { method: 'POST', body: JSON.stringify({ status, reviewNote, settlementReference }) },
  );
}

export function getAdminTransactions() {
  return apiRequest<{ transactions: AdminTransaction[] }>('/admin/transactions');
}

export function getAdminAlerts() {
  return apiRequest<{ alerts: AdminAlert[] }>('/admin/alerts');
}

export function updateAdminAlert(alertId: string, status: 'REVIEWED' | 'RESOLVED') {
  return apiRequest<{ alert: { id: string; status: AdminAlert['status'] } }>(
    `/admin/alerts/${encodeURIComponent(alertId)}`,
    { method: 'PATCH', body: JSON.stringify({ status }) },
  );
}

export function getAdminAuditLog() {
  return apiRequest<{ logs: AdminAuditLog[] }>('/admin/audit');
}

export function getAdminSettings() {
  return apiRequest<AdminDashboard['controls']>('/admin/settings');
}

export function getAdminFairnessReview() {
  return apiRequest<{
    threshold: number;
    minimumGames: number;
    players: AdminFairnessPlayer[];
  }>('/admin/fairness/review');
}

export function updateAdminSettings(settings: {
  winRateAlertThreshold: number;
  minimumGamesForWinRateAlert: number;
}) {
  return apiRequest<AdminDashboard['controls']>('/admin/settings', {
    method: 'PATCH',
    body: JSON.stringify(settings),
  });
}

export function getSocketUrl() {
  return process.env.EXPO_PUBLIC_SOCKET_URL || apiUrl.replace(/\/api\/?$/, '');
}

export async function getSocketToken() {
  await ensureSession();
  return token;
}
