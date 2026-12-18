// A stand-in for react-native in Node: every component draws a plain element of its own name, so react-test-renderer can run the real screens
// (their state, hooks, effects and conditional branches) and a crash in a screen fails a test. Nothing is drawn on a screen.
import React from "react";
const host = (name) => { const Component = React.forwardRef((props, ref) => React.createElement(name, { ...props, ref }, props.children)); Component.displayName = name; return Component; };
export const View = host("View"), Text = host("Text"), Pressable = host("Pressable"), ScrollView = host("ScrollView"), TextInput = host("TextInput"), Image = host("Image");
export const Modal = ({ visible = true, children }) => (visible ? React.createElement("Modal", null, children) : null);
export const KeyboardAvoidingView = host("KeyboardAvoidingView"), ActivityIndicator = host("ActivityIndicator"), RefreshControl = host("RefreshControl");
export const StyleSheet = { create: (styles) => styles, flatten: (style) => (Array.isArray(style) ? Object.assign({}, ...style.flat(Infinity).filter(Boolean)) : style || {}), hairlineWidth: 1, absoluteFillObject: {} };
export const Platform = { OS: "android", select: (choices) => (choices && (choices.android ?? choices.default)) };
export const Alert = { alert: () => {} };
export const Linking = { openURL: async () => {}, canOpenURL: async () => true };
export const Share = { share: async () => ({ action: "sharedAction" }) };
export const BackHandler = { addEventListener: () => ({ remove() {} }) };
export const AppState = { currentState: "active", addEventListener: () => ({ remove() {} }) };
export const useColorScheme = () => "light";
export default { View, Text, Platform, StyleSheet, Alert };
