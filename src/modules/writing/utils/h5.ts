/** uni-app <view> refs are component instances on H5, not DOM elements. */
export function h5Element(value: unknown): HTMLElement | null {
    const candidate = value && typeof value === 'object' && '$el' in value ? (value as { $el: unknown }).$el : value;
    return candidate && typeof candidate === 'object' && 'nodeType' in candidate && candidate.nodeType === 1 ? candidate as HTMLElement : null;
}
