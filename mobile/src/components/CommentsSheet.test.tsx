// The Ocean's comments sheet above the keyboard (found on UAT 2026-11-03: typing a comment, the
// input was out of sight). Android reports the keyboard without the navigation bar, so the sheet
// must keep the bottom inset while the keyboard is up, as the comments screen does.
import { act, render, screen } from '@testing-library/react-native';
import { Keyboard, Platform, StyleSheet } from 'react-native';
import { closeComments, CommentsSheetHost, openComments } from './CommentsSheet';

jest.mock('expo-router', () => ({ usePathname: () => '/' }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 48, left: 0, right: 0 }) }));
jest.mock('./CommentsPanel', () => ({ CommentsPanel: () => null }));

type Listener = (e: { endCoordinates: { height: number } }) => void;

describe('CommentsSheetHost', () => {
  const os = Platform.OS;
  // Every listener: KeyboardAvoidingView listens to the same events as the hook.
  let listeners: Record<string, Listener[]>;
  const emit = (event: string, height: number) => listeners[event]?.forEach((l) => l({ endCoordinates: { height } }));

  beforeEach(() => {
    Platform.OS = 'android';
    listeners = {};
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, listener: Listener) => {
      (listeners[event] ??= []).push(listener);
      return { remove: jest.fn() };
    }) as never);
  });
  afterEach(() => { Platform.OS = os; act(() => closeComments()); jest.restoreAllMocks(); });

  it('keeps the input clear of the navigation bar while the keyboard is up', () => {
    render(<CommentsSheetHost />);
    act(() => openComments('v1'));
    const bottom = () => StyleSheet.flatten(screen.getByTestId('comments-sheet').props.style).paddingBottom as number;
    const before = bottom();
    expect(before).toBeGreaterThanOrEqual(48);

    act(() => emit('keyboardDidShow', 280));
    expect(bottom()).toBe(before);
  });
});
