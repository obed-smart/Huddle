import { db } from "../../db";
import {
  meetInviteeTable,
  meetParticipantTable,
  meetTable,
} from "../../db/schema/schema.meet";
import { socketGateway } from "../../sockets/socket.gateway";
import MeetController from "./meet.controllers";
import MeetRepository from "./meet.repository";
import MeetService from "./meet.services";
import { meetEvent } from "./meet.event";
import InMemoryMeetRegistry from "./meet.registry";

const meetRepository = new MeetRepository(
  db,
  meetTable,
  meetParticipantTable,
  meetInviteeTable,
);

const meetRegistry = new InMemoryMeetRegistry();

const meetService = new MeetService(
  meetRepository,
  socketGateway,
  meetRegistry,
);

const meetController = new MeetController(meetService, meetRegistry);

export { meetController, meetService, meetEvent , meetRegistry};
