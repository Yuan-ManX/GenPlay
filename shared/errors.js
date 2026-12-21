// Only static, deliberate failures are suitable for public responses.
export function publicError(err) {
  if (err?.name === 'AbortError') return '操作已停止。';
  if (err?.name === 'TimeoutError') return '操作超时，请稍后重试。';
  if (err?.status === 409) return '状态已变化，请刷新后重试。';
  if (err?.status === 404) return '未找到请求的内容。';
  if (err?.status === 413) return '请求过大。';
  if (err?.status === 400) return '请求格式或参数不正确。';
  return '操作未完成，请检查配置或稍后重试。';
}
