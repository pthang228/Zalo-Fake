// Bang mau + do do theo phong cach Zalo
export const colors = {
  primary: '#0068FF',        // xanh Zalo
  primaryDark: '#0050C8',
  primarySoft: '#EAF2FF',     // nen nhat cho icon / chip
  headerBlue: '#0068FF',

  bg: '#FFFFFF',
  bgMuted: '#F2F4F7',
  chatBg: '#E2E8F0',         // nen khung chat kieu Zalo (xam xanh nhat)

  bubbleSelf: '#E3EFFF',     // bong bong tin cua minh (xanh nhat)
  bubbleSelfBorder: '#C3D9F6',
  bubbleOther: '#FFFFFF',
  bubbleOtherBorder: '#DDE2E8',
  bubbleText: '#1B1B1B',

  text: '#1B1B1B',
  textMuted: '#7D8389',
  textLight: '#A1A6AB',
  border: '#E4E6EB',
  separator: '#EEEFF0',

  danger: '#E4483B',
  success: '#2ECC71',
  online: '#31CC6F',
  offline: '#C4C9CE',

  white: '#FFFFFF',
  black: '#000000',
  callBg: '#12232E',

  searchBarBg: 'rgba(255,255,255,0.22)',   // o tim kiem tren header xanh
  headerText: '#FFFFFF',
};

// Bang mau avatar ngau nhien theo ten
export const avatarPalette = ['#0068FF', '#F5A623', '#7B61FF', '#2ECC71', '#E4483B', '#00B8D9', '#FF6B9D', '#12B886'];

export const spacing = (n: number) => n * 4;

// Bong do nhe cho the (card) - iOS dung shadow*, Android dung elevation
export const cardShadow = {
  shadowColor: '#0B1A33', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2,
} as const;
