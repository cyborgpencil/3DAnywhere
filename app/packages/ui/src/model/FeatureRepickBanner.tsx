import type { ReactElement } from 'react';
import { UiIcon } from '../components/Icons';
import './model-chrome.css';

export type FeatureRepickBannerProps = {
  readonly featureName: string;
  readonly message: string;
  readonly mode: 'pre-feature' | 'full';
  readonly onSwitchToPreFeature?: (() => void) | undefined;
};

/** Inline banner surfaced while editing any feature with a missing/broken upstream reference. */
export function FeatureRepickBanner(props: FeatureRepickBannerProps): ReactElement {
  return (
    <div
      className="feature-repick-banner"
      role="status"
      aria-live="polite"
      data-testid="feature-repick-banner"
    >
      <UiIcon name="warning" size={14} color="#ff8a3d" />
      <div className="feature-repick-banner__body">
        <span className="feature-repick-banner__title">
          {props.featureName}: Missing reference · Re-pick target in viewport
        </span>
        <span className="feature-repick-banner__msg">{props.message}</span>
      </div>
      {props.onSwitchToPreFeature ? (
        <button
          type="button"
          className="feature-repick-banner__btn"
          data-testid="feature-repick-pre-btn"
          onClick={props.onSwitchToPreFeature}
        >
          Pre-feature
        </button>
      ) : null}
    </div>
  );
}
