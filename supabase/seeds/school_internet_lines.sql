-- School internet projects: the free Octotel lines for FET and GET (The Leadership College),
-- and the internet line for the Hifth school, which shares a campus with the Leadership Institute.
-- Safe to run again: a project or step that is already there is left alone.

do $$
declare
  v_client  uuid;
  v_campus  uuid;
  v_project uuid;
  v_count   int;
  v_name    text;
  v_school  text;
begin
  -- The client: there must be exactly one with this name
  select count(*) into v_count from public.clients where name ilike '%leadership college%';
  if v_count <> 1 then
    raise exception 'Expected one client called "The Leadership College", found %. Nothing was added.', v_count;
  end if;
  select id into v_client from public.clients where name ilike '%leadership college%';

  foreach v_school in array array['FET', 'GET'] loop
    v_name := v_school || ' school: Octotel internet line';

    -- Link the campus if it is set up in Work Hub (left empty if not)
    select id into v_campus from public.campuses
    where client_id = v_client and name ~* ('\m' || v_school || '\M')
    order by sort limit 1;

    select id into v_project from public.projects where client_id = v_client and name = v_name;
    if v_project is null then
      insert into public.projects (client_id, campus_id, name, type, phase, status, summary)
      values (v_client, v_campus, v_name, 'Network', 'plan', 'active',
              'Free internet line from Octotel for the ' || v_school || ' school.')
      returning id into v_project;
    end if;

    insert into public.project_items (project_id, position, area, title, status)
    select v_project, x.pos, x.area, x.title, x.status
    from (values
      (1, 'Octotel line',   'Get the free line from Octotel',            'done'),
      (2, 'Octotel line',   'Confirm the installation date',             'todo'),
      (3, 'Octotel line',   'Line installed and live',                   'todo'),
      (4, 'School network', 'Connect the line to the school''s router',  'todo'),
      (5, 'School network', 'Test the speed and Wi-Fi around the school', 'todo'),
      (6, 'Handover',       'Tell the school it is ready',               'todo')
    ) as x(pos, area, title, status)
    where not exists (
      select 1 from public.project_items i where i.project_id = v_project and i.title = x.title
    );

    -- The day the line was secured isn't recorded, so leave it empty rather than showing today
    update public.project_items set done_on = null
    where project_id = v_project and title = 'Get the free line from Octotel' and created_at = now();
  end loop;

  -- Hifth school (its own client in Work Hub)
  select count(*) into v_count from public.clients where name ilike '%hifth%' or name ilike '%hifz%';
  if v_count <> 1 then
    raise exception 'Expected one Hifth client, found %. Nothing was added.', v_count;
  end if;
  select id into v_client from public.clients where name ilike '%hifth%' or name ilike '%hifz%';
  v_name := 'Hifth school: free internet line';

  select id into v_project from public.projects where client_id = v_client and name = v_name;
  if v_project is null then
    insert into public.projects (client_id, name, type, phase, status, summary)
    values (v_client, v_name, 'Network', 'plan', 'active',
            'Free internet line for the Hifth school, on the campus it shares with the Two Oceans Leadership Institute.')
    returning id into v_project;
  end if;

  insert into public.project_items (project_id, position, area, title, status)
  select v_project, x.pos, x.area, x.title, x.status
  from (values
    (1, 'Internet line',  'Get the free internet line',                         'done'),
    (2, 'Internet line',  'Line installed and live',                       'todo'),
    (3, 'School network', 'Connect the line to the campus router',         'todo'),
    (4, 'School network', 'Test the speed and Wi-Fi around the campus',    'todo'),
    (5, 'Handover',       'Tell the school and the institute it is ready', 'todo')
  ) as x(pos, area, title, status)
  where not exists (
    select 1 from public.project_items i where i.project_id = v_project and i.title = x.title
  );
  update public.project_items set done_on = null
  where project_id = v_project and title = 'Get the free internet line' and created_at = now();
end $$;

-- Shows the three projects
select p.name as project, c.name as client, coalesce(ca.name, 'not linked') as campus
from public.projects p
join public.clients c on c.id = p.client_id
left join public.campuses ca on ca.id = p.campus_id
where p.name like '%school: %internet line'
order by p.name;
