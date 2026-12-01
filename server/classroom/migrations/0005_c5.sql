-- C-5: player metadata on lesson packages (chapters + quiz come from the
-- Studio manifest inside the signed package; stored denormalized for play)
ALTER TABLE lesson_packages
  ADD COLUMN chapters jsonb,
  ADD COLUMN quiz    jsonb;
