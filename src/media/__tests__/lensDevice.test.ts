import { pickLensConfig, type DeviceInfo } from '../lensDevice';

const triple: DeviceInfo = {
  id: 'back-triple', position: 'back',
  physicalDevices: ['ultra-wide-angle', 'wide-angle', 'telephoto'],
  minZoom: 0.6, maxZoom: 10, neutralZoom: 1,
};
const wideOnly: DeviceInfo = {
  id: 'back-wide', position: 'back', physicalDevices: ['wide-angle'],
  minZoom: 1, maxZoom: 8, neutralZoom: 1,
};
const front: DeviceInfo = {
  id: 'front', position: 'front', physicalDevices: ['ultra-wide-angle', 'wide-angle'],
  minZoom: 0.5, maxZoom: 4, neutralZoom: 1,
};

describe('pickLensConfig', () => {
  it('drives a multi-cam device by zoom: ultrawide -> minZoom', () => {
    expect(pickLensConfig('ultrawide', [wideOnly, triple])).toEqual({
      deviceId: 'back-triple', zoom: 0.6, label: '0.6x', exact: true,
    });
  });

  it('main -> neutralZoom', () => {
    expect(pickLensConfig('main', [triple])).toEqual({
      deviceId: 'back-triple', zoom: 1, label: '1x', exact: true,
    });
  });

  it('tele -> neutralZoom * 3, clamped to maxZoom', () => {
    expect(pickLensConfig('tele', [triple]).zoom).toBe(3);
    expect(pickLensConfig('tele', [{ ...triple, maxZoom: 2.5 }]).zoom).toBe(2.5);
  });

  it('falls back to a single back device holding the wanted lens, at its neutralZoom', () => {
    const tele: DeviceInfo = {
      id: 'back-tele', position: 'back', physicalDevices: ['telephoto'],
      minZoom: 1, maxZoom: 5, neutralZoom: 2,
    };
    expect(pickLensConfig('tele', [wideOnly, tele])).toEqual({
      deviceId: 'back-tele', zoom: 2, label: '3x', exact: true,
    });
  });

  it('falls back to main with exact false when the lens does not exist', () => {
    expect(pickLensConfig('ultrawide', [wideOnly])).toEqual({
      deviceId: 'back-wide', zoom: 1, label: '1x', exact: false,
    });
    expect(pickLensConfig('tele', [wideOnly])).toMatchObject({ exact: false, label: '1x' });
  });

  it('ignores front devices', () => {
    expect(pickLensConfig('ultrawide', [front, wideOnly])).toMatchObject({
      deviceId: 'back-wide', exact: false,
    });
  });

  it('throws when there is no back device', () => {
    expect(() => pickLensConfig('main', [front])).toThrow(/back camera/i);
  });
});
