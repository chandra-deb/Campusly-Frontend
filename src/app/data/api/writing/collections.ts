import type * as W from '@/app/data/models/writing';
import * as M from '@/app/data/models/writing';
import { writingCall as call, writingVoid, writingQuery as query, writingId as id } from './client';

const collection = (collectionId: number) => `/collections/${id(collectionId)}`;
export const createCollection = (data: W.CreateCollectionRequest): Promise<W.CollectionResponse> => call('/collections', 'POST', M.mapCollectionResponse, data);
export const updateCollection = (collectionId: number, data: W.UpdateCollectionRequest): Promise<W.CollectionResponse> => call(collection(collectionId), 'PATCH', M.mapCollectionResponse, data);
export const deleteCollection = (collectionId: number): Promise<void> => writingVoid(collection(collectionId), 'DELETE');
export const getMyCollections = (params?: W.PageParams): Promise<W.Page<W.CollectionResponse>> => call(`/me/collections${query(params)}`, 'GET', M.mapPage(M.mapCollectionResponse));
export const getStudentCollections = (studentId: number, params?: W.PageParams): Promise<W.Page<W.CollectionResponse>> => call(`/students/${id(studentId)}/collections${query(params)}`, 'GET', M.mapPage(M.mapCollectionResponse));
export const getCollection = (collectionId: number): Promise<W.CollectionResponse> => call(collection(collectionId), 'GET', M.mapCollectionResponse);
export const getCollectionPosts = (collectionId: number, params?: W.PageParams): Promise<W.Page<W.PublicPostSummary>> => call(`${collection(collectionId)}/posts${query(params)}`, 'GET', M.mapPage(M.mapPublicPostSummary));
export const putCollectionPost = (collectionId: number, postId: number, data: W.MembershipRequest = {}): Promise<W.MembershipResponse> => call(`${collection(collectionId)}/posts/${id(postId)}`, 'PUT', M.mapMembershipResponse, data);
export const removeCollectionPost = (collectionId: number, postId: number): Promise<void> => writingVoid(`${collection(collectionId)}/posts/${id(postId)}`, 'DELETE');
