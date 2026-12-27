// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import {
  removeCommunityPicture,
  setCommunityPicture,
  type CommunitySummary,
} from '../api/communities'
import { CommunityMark } from '../ui/CommunityMark'
import { PictureEditor } from '../ui/PictureEditor'

/**
 * The owner chooses a picture for the community (ADR 0159), shown in place of
 * its mark. The new version arrives as a live change, as a colour does.
 */
export function PictureSetting({
  community,
}: {
  community: Pick<CommunitySummary, 'id' | 'name' | 'color' | 'picture'>
}) {
  const { t } = useTranslation()
  const { id, name, color, picture } = community
  return (
    <section className="community-picture-setting" aria-labelledby="community-picture-heading">
      <h3 id="community-picture-heading" className="setting-heading">
        {t('communities.picture')}
      </h3>
      <PictureEditor
        square
        has={!!picture}
        onSave={async (image) => void (await setCommunityPicture(id, image))}
        onRemove={async () => void (await removeCommunityPicture(id))}
      >
        <div className="community-picture-now">
          <CommunityMark id={id} color={color} picture={picture} size="large" />
          <strong>{name}</strong>
        </div>
      </PictureEditor>
      <p className="muted">{t('communities.pictureSeenBy')}</p>
    </section>
  )
}
