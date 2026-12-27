import React from 'react';
import { useResolvedMediaUrl } from '../../hooks/useResolvedMediaUrl';

interface ResolvedImgProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src?: string;
}

export function ResolvedImg({ src, ...rest }: ResolvedImgProps) {
  const resolved = useResolvedMediaUrl(src);
  if (!resolved) return null;
  return <img src={resolved} {...rest} />;
}

