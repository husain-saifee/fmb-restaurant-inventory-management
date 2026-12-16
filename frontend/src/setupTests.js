import { TextEncoder, TextDecoder } from 'util';
import '@testing-library/jest-dom';

if (typeof global.TextEncoder === 'undefined') {
  global.TextEncoder = TextEncoder;
}
if (typeof global.TextDecoder === 'undefined') {
  global.TextDecoder = TextDecoder;
}

if (typeof window.URL.createObjectURL !== 'function') {
  window.URL.createObjectURL = jest.fn(() => 'blob:mock-url');
}
if (typeof window.URL.revokeObjectURL !== 'function') {
  window.URL.revokeObjectURL = jest.fn();
}
