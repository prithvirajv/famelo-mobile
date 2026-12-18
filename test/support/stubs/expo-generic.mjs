// One stand-in for every Expo module the app imports. The functions answer "nothing happened" so a screen can draw.
const resolved = async () => ({});
export const StatusBar = () => null;
export const Ionicons = (props) => null;
export const SafeAreaProvider = ({ children }) => children;
export const SafeAreaView = ({ children }) => children;
export const useSafeAreaInsets = () => ({ top: 0, bottom: 0, left: 0, right: 0 });
// image / document pickers
export const requestMediaLibraryPermissionsAsync = async () => ({ granted: true }), requestCameraPermissionsAsync = async () => ({ granted: true });
export const launchImageLibraryAsync = async () => ({ canceled: true, assets: [] }), launchCameraAsync = async () => ({ canceled: true, assets: [] });
export const getDocumentAsync = async () => ({ canceled: true, assets: [] });
export const MediaTypeOptions = { Images: "Images" };
// file system
export const documentDirectory = "file:///docs/", cacheDirectory = "file:///cache/", EncodingType = { UTF8: "utf8", Base64: "base64" };
export const readAsStringAsync = async () => "", writeAsStringAsync = resolved, deleteAsync = resolved, getInfoAsync = async () => ({ exists: false }), uploadAsync = resolved;
// local authentication / print / notifications / device / constants
export const hasHardwareAsync = async () => false, isEnrolledAsync = async () => false, authenticateAsync = async () => ({ success: true });
export const AuthenticationType = { FINGERPRINT: 1, FACIAL_RECOGNITION: 2 }, supportedAuthenticationTypesAsync = async () => [];
export const printToFileAsync = async () => ({ uri: "file:///x.pdf" }), printAsync = resolved;
export const getPermissionsAsync = async () => ({ status: "denied" }), requestPermissionsAsync = async () => ({ status: "denied" }), getExpoPushTokenAsync = async () => ({ data: "" });
export const setNotificationHandler = () => {}, setNotificationChannelAsync = resolved, AndroidImportance = { DEFAULT: 3, HIGH: 4 };
export const isDevice = true, osName = "Android";
export const expoConfig = { extra: {} }, easConfig = {}, executionEnvironment = "storeClient";
export default { expoConfig, easConfig, executionEnvironment };
